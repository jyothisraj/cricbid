import React, { useState } from 'react';
import ImageWithFallback from '../components/ImageWithFallback';
import EventBanner from '../components/EventBanner';
import { apiPost, getDb, sanitizeKey } from '../services/api';

const groups = {
  Career: ['Matches'],
  Batting: ['Runs', "100's", "50's", "30's", 'SR', 'Avg'],
  Bowling: ['Wickets','5 Wkts','3 Wkts','Economy'],
  Fielding: ['Catches','Runouts','Stumpings']
};
const labels = { SR: 'Strike Rate', Avg: 'Batting Avg' };

async function refreshAuctionStats(event, profile, changes) {
  const db = await getDb();
  if (!db) throw Error('Auction database unavailable');
  const matches = player => player &&
    String(player.Name || player.name || player.playerName || '').trim() === profile.name.trim() &&
    String(player['Booking ID'] ?? player.bookingId ?? player.id ?? '').trim() === profile.booking.trim();
  const paths = ['auctions/' + event + '/players'];
  if (event === 'ESL2026') paths.push('eslAuction/players');
  const refresh = async ref => {
    await ref.once('value');
    await ref.transaction(player => matches(player) ? {...player,...changes} : undefined, undefined, false);
  };
  for (const path of paths) {
    const roster = await db.ref(path).once('value');
    const candidates = [];
    roster.forEach(child => { if (matches(child.val())) candidates.push(child.ref); });
    if (candidates.length === 1) await refresh(candidates[0]);
  }
  await refresh(db.ref('players/' + event + '/' + sanitizeKey(profile.name)));
}

function RegistrationSummary({profile}) {
  const details = profile?.details;
  if (!details) return null;
  const fields = [
    ...(profile.contact ? [['Phone', details.phone], ['Wicket keeper', details.keeper]] : [['Club', details.club]]), ['Age', details.age], ['Cricketing profile', details.role],
    ['Batting profile', details.batting], ['Bowling profile', details.bowling]
  ];
  return <article className="registration-summary" aria-label="Selected player details">
    <ImageWithFallback src={details.photo} alt={profile.name} containerStyle={{width:'100%',height:'auto',aspectRatio:'1',borderRadius:10,background:'var(--border-subtle)'}} />
    <div>
      <div style={{display:'flex', alignItems:'baseline', flexWrap:'wrap', gap:8}}>
        <h2 style={{overflowWrap:'anywhere'}}>{profile.name}</h2>
        {!window.PlayerCategories.isAuctionActive(details) && (
          <strong style={{marginLeft:'auto', color:'#ff6262', fontWeight:800}}>Reserved</strong>
        )}
      </div>
      <dl>{fields.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value || '\u2014'}</dd></div>)}</dl>
    </div>
  </article>;
}

export default function PlayerStatsEditor({eventCode, tournament, profileView}) {
  const [bookingId,setBookingId] = useState('');
  const [session,setSession] = useState('');
  const [profiles,setProfiles] = useState([]);
  const [id,setId] = useState('');
  const [contact,setContact] = useState({});
  const selected = profiles.find(p => p.id === id);
  const [stats,setStats] = useState({});
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  function select(profile) {
    setId(profile?.id || '');
    setContact(profile?.contact || {});
    setStats(profile?.stats || {});
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      let payload;
      if (session && profileView) {
        const changes = {};
        if (contact.link !== selected.contact.link) changes.link = contact.link.trim();
        if (contact.club !== selected.contact.club) changes.club = contact.club.trim();
        if (!Object.keys(changes).length) { setMessage('No changes to save.'); return; }
        payload = {action:'savePlayerContact', session, profileId:id, changes};
      } else if (session) {
        const original = profiles.find(p => p.id === id).stats;
        const changes = Object.fromEntries(Object.entries(stats).filter(([k,v])=>v !== original[k]));
        if (!Object.keys(changes).length) { setMessage('No changes to save.'); return; }
        payload = {action:'saveCareerStats',session,profileId:id,stats:changes};
      } else {
        payload = {action:profileView ? 'lookupPlayerContact' : 'lookupCareerBooking',bookingId:bookingId.trim()};
      }
      const result = await apiPost({...payload,eventCode});
      if (result.error) throw Error(result.error);
      if (session && profileView) {
        if (!result.success) throw Error('Unable to save player details.');
        const updated = {link:contact.link.trim(), club:contact.club.trim()};
        setContact(updated);
        setProfiles(profiles.map(p => p.id === id ? {...p,contact:updated} : p));
        setMessage(result.queued ? 'Saved. CricHeroes lookup queued. Look up your booking again later for updated stats.' : 'Player details saved.');
      } else if (session) {
        setProfiles(profiles.map(p=>p.id === id ? {...p,stats} : p));
        try {
          await refreshAuctionStats(eventCode, profiles.find(p=>p.id===id), payload.stats);
          setMessage('Career statistics saved.');
        } catch {
          setMessage('Statistics saved to the registration sheet. The auction display could not be refreshed.');
        }
      } else {
        if (!result.session || !result.profiles?.length) throw Error('Unable to load registration.');
        if (profileView && result.profiles.length !== 1) throw Error('Duplicate booking ID. Contact the event organiser.');
        if (profileView && !result.profiles[0].contact?.hasOwnProperty('club')) throw Error('Profile service needs an update. Contact the organiser.');
        setSession(result.session);
        setProfiles(result.profiles);
        select(result.profiles.length === 1 ? result.profiles[0] : null);

      }
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  }
  return <main className="glass-panel career-editor">
    <EventBanner event={tournament} className="career-event-banner" />
    <h1>{profileView ? 'Update player profile' : 'Update career statistics'}</h1><p>{eventCode}</p>
    <form onSubmit={submit}><fieldset disabled={busy}>
      {!session && <label>Booking ID<input type="text" maxLength={150} required value={bookingId} onChange={e=>setBookingId(e.target.value)} /></label>}
      {session && !profileView && <label>Player profile<select value={id} onChange={e=>{ select(profiles.find(p=>p.id===e.target.value)); setMessage(''); }}>
        <option value="">Choose a registration</option>{profiles.map((p,i)=><option key={p.id} value={p.id}>{p.name} · {p.booking || 'Registration '+(i+1)}</option>)}
      </select></label>}
      {id && <RegistrationSummary key={id} profile={profiles.find(p=>p.id === id)} />}
      {id && profileView && <section>
        <p>Your career statistics will be updated in 1 - 2hrs.</p>
        <label>CricHeroes profile link
          <input type="url" maxLength={500} value={contact.link || ''}
            placeholder="https://cricheroes.com/player-profile/12345/cricket-player/stats"
            onChange={e=>{setContact({...contact,link:e.target.value});setMessage('');}} />
        </label>
        <label>Club name
          <input type="text" maxLength={100} value={contact.club || ''}
            onChange={e=>{setContact({...contact,club:e.target.value});setMessage('');}} />
        </label>
        <div className="profile-records">
          {Object.entries(groups).map(([group,fields])=><article key={group}>
            <h3>{group}</h3>
            <dl>{fields.map(key=><div key={key}>
              <dt>{labels[key] || key}</dt><dd>{stats[key] === '' ? '—' : stats[key] ?? '—'}</dd>
            </div>)}</dl>
          </article>)}
        </div>
      </section>}
      {id && !profileView && Object.entries(groups).map(([group,fields])=><section key={group}><h2>{group}</h2><div>{fields.map(key=><label key={key}>{labels[key] || key}<input type="number" min="0" step={labels[key] || key==='Economy' ? 'any' : '1'} value={stats[key] ?? ''} onChange={e=>setStats({...stats,[key]:e.target.value})}/></label>)}</div></section>)}
      <button type="submit" className="btn btn-primary" disabled={busy || Boolean(session && !id)}>{session ? (profileView ? 'Save changes' : 'Save statistics') : 'Find registration'}</button>
      {session && <button type="button" className="btn btn-outline" onClick={()=>{setSession('');setBookingId('');select(null);setProfiles([]);setMessage('');}}>Finish</button>}
    </fieldset></form><p role="status">{message}</p></main>;
}
