const key = value => String(value ?? '').trim().toLowerCase();

function members(list, legacy) {
  return Array.isArray(list) && list.length ? list : String(legacy || '').split(',');
}

export function standings(event, teams, players, sales) {
  const rounds = (event.playerCategories || []).filter(rule => rule.roundId && rule.roundId !== 'non-category');
  const columns = rounds.map(r => ({ id: String(r.roundId), name: r.name }));
  const people = new Map(players.map(p => [key(p.Name || p.name || p['Player Name'] || p.Player), p]));
  const known = new Set(columns.map(c => c.id));
  const rows = teams.map(team => {
    const bought = sales.filter(s => key(s.team) === key(team.teamName));
    const squad = new Set([
      ...members(team.owners, team.ownerName),
      ...members(team.iconPlayers, team.iconPlayer),
      ...members(team.retainedPlayers, team.retainedPlayer),
      ...bought.map(s => s.playerName || s.player)
    ].map(key).filter(Boolean));
    const counts = new Map();
    if (rounds.length) for (const sale of bought) {
      let id = String(sale.roundId || '');
      const person = people.get(key(sale.playerName || sale.player));
      // Legacy results have no recorded round. Never assign a sale to two rounds.
      if (!id && person) {
        const { matchedRules } = window.PlayerCategories.classify(person, event);
        const matches = rounds.filter(r => matchedRules.includes(r.name));
        if (matches.length === 1) id = String(matches[0].roundId);
      }
      if (!known.has(id)) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return { team, counts, size: squad.size };
  });
  return { rows, columns };
}
