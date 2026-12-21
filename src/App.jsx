import React, { useState, useEffect } from 'react';
import TournamentHub from './pages/TournamentHub';
import TeamLogin from './pages/TeamLogin';
import PublicDashboard from './pages/PublicDashboard';
import PlayerExplorer from './pages/PlayerExplorer';
import PlayerStatsEditor from './pages/PlayerStatsEditor';
import SponsorFooter from './components/SponsorFooter';
import FixtureRaffle from './pages/FixtureRaffle';
import Admin from './pages/Admin';
import { getDb } from './services/api';

function AuctionScreen({ eventCode, stream, teamView, playersView, statsView, profileView, onNavigate }) {
  const [event, setEvent] = useState(null);
  useEffect(() => {
    let active = true;
    let ref;
    const useDefault = () => { if (active) setEvent({}); };
    const update = snap => { if (active) setEvent(snap.val() || {}); };
    getDb().then(db => {
      if (!active) return;
      if (!db) { setEvent({}); return; }
      ref = db.ref(`events/${eventCode.toUpperCase()}`);
      ref.on('value', update, useDefault);
    }).catch(useDefault);
    return () => {
      active = false;
      if (ref) ref.off('value', update);
    };
  }, [eventCode]);
  if (statsView || profileView) return <PlayerStatsEditor profileView={profileView} eventCode={eventCode} tournament={event} />;
  if (playersView) return <PlayerExplorer eventCode={eventCode} tournament={event} onNavigate={onNavigate} />;
  if (!event) return <p>Loading auction…</p>;
  if (teamView && event.auctionMode !== 'offline') return <TeamLogin tournament={event} eventCode={eventCode} onNavigate={onNavigate} />;
  return <PublicDashboard stream={stream} tournament={event} eventCode={eventCode} onNavigate={onNavigate} offline={event.auctionMode === 'offline'} />;
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('App render error caught by boundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ maxWidth: '600px', margin: '60px auto', padding: '30px', textAlign: 'center' }} className="glass-panel">
          <div style={{ fontSize: '3rem', marginBottom: '12px' }}>⚠️</div>
          <h2 style={{ color: '#EF4444', marginBottom: '10px' }}>Something went wrong</h2>
          <p style={{ color: 'var(--slate-400)', fontSize: '0.9rem', marginBottom: '20px' }}>
            {this.state.error?.message || 'An unexpected rendering error occurred.'}
          </p>
          <button 
            className="btn btn-primary"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [currentPath, setCurrentPath] = useState(window.location.hash.replace(/^#/, '') || window.location.pathname);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '') || window.location.pathname;
      setCurrentPath(hash);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigate = (path) => {
    window.location.hash = path;
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Route matching:
  // /team-login/:eventCode (alias: /team-view/:eventCode)
  // /spectator/:eventCode (alias: /public-dashboard/:eventCode)
  // /players/:eventCode
  // /admin
  // /
  const cleanPath = currentPath.split('?')[0];
  const queryParams = new URLSearchParams(currentPath.includes('?') ? currentPath.split('?')[1] : window.location.search);
  const segments = cleanPath.split('/').filter(Boolean);
  const route = segments[0] || '';
  const isSpectator = ['spectator', 'public-dashboard', 'dashboard'].includes(route);
  const showSponsors = route === 'players' || isSpectator;
  const paramEventCode = segments[1] || queryParams.get('event') || queryParams.get('code') || 'ESL2026';

  if (route === 'raffle' && segments[1]) {
    const raffleEventCode = segments[1].toUpperCase();
    return <ErrorBoundary key={currentPath}>
      <FixtureRaffle eventCode={raffleEventCode} />
      <SponsorFooter eventCode={raffleEventCode} />
    </ErrorBoundary>;
  }
  if (route === 'stream' && segments[1]) {
    return <ErrorBoundary key={currentPath}><AuctionScreen stream eventCode={paramEventCode.toUpperCase()} /></ErrorBoundary>;
  }

  let pageContent = null;
  if (route === 'team-login' || route === 'team-view' || route === 'team_view') {
    pageContent = <AuctionScreen key={paramEventCode} teamView eventCode={paramEventCode} onNavigate={navigate} />;
  } else if (isSpectator) {
    pageContent = <AuctionScreen key={paramEventCode} eventCode={paramEventCode} onNavigate={navigate} />;
  } else if (route === 'player-profile' && segments[1]) {
    pageContent = <AuctionScreen profileView key={paramEventCode} eventCode={paramEventCode.toUpperCase()} />;
  } else if (route === 'player' && segments[1]) {
    pageContent = <AuctionScreen statsView key={paramEventCode} eventCode={paramEventCode.toUpperCase()} />;
  } else if (route === 'players') {
    pageContent = <AuctionScreen key={paramEventCode} playersView eventCode={paramEventCode} onNavigate={navigate} />;
  } else if (route === 'admin') {
    pageContent = <Admin eventCode={paramEventCode} onNavigate={navigate} />;
  } else {
    pageContent = <TournamentHub onNavigate={navigate} />;
  }

  const isHome = cleanPath === '/' || cleanPath === '';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Navbar */}
      <nav className="glass-header" style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        padding: '14px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        {/* Brand */}
        <div 
          onClick={() => navigate('/')} 
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <span style={{ fontSize: '1.4rem' }}>🏏</span>
          <span style={{ fontFamily: 'Outfit', fontSize: '1.35rem', fontWeight: 800, color: '#FFFFFF' }}>
            Cric<span style={{ color: '#F59E0B' }}>Bid</span>
          </span>
        </div>
      </nav>

      {/* Main Content */}
      <main style={{ flex: 1 }}>
        <ErrorBoundary key={currentPath}>
          {pageContent}
        </ErrorBoundary>
      </main>

      {/* Footer */}
      {!showSponsors && <footer style={{
        padding: '24px',
        textAlign: 'center',
        borderTop: '1px solid var(--border-subtle)',
        fontSize: '0.8rem',
        color: 'var(--slate-500)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '16px',
        flexWrap: 'wrap'
      }}>
        <span>CricBid © 2026 — Modern Multi-Tournament Live Cricket Auction System.</span>
        <button 
          onClick={() => navigate('/admin')}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--slate-500)',
            cursor: 'pointer',
            fontSize: '0.78rem',
            textDecoration: 'underline',
            padding: 0
          }}
        >
          ⚙️ Admin Console
        </button>
      </footer>}
      {showSponsors && <SponsorFooter key={paramEventCode} eventCode={paramEventCode} />}
    </div>
  );
}
