const key = value => String(value ?? '').trim().toLowerCase();

function members(list, legacy) {
  return Array.isArray(list) && list.length ? list : String(legacy || '').split(',');
}

export function standings(event, teams, players, sales) {
  const rounds = (event.playerCategories || []).filter(rule => rule.roundId && rule.roundId !== 'non-category');
  const columns = rounds.map(r => ({ id: String(r.roundId), name: r.name }));
  const people = new Map();
  for (const player of players) {
    if (!player) continue;
    const field = Object.keys(player).find(h =>
      /^(name|playername|fullname|player)$/i.test(h.replace(/[\s_-]/g, '')) && player[h]);
    if (field) people.set(key(player[field]), player);
  }
  const rows = teams.map(team => {
    const bought = sales.filter(s => key(s.team) === key(team.teamName));
    const squad = new Set([
      ...members(team.owners?.length ? team.owners : team.ownerPlayers, team.ownerName),
      ...members(team.iconPlayers, team.iconPlayer),
      ...members(team.retainedPlayers, team.retainedPlayer),
      ...bought.map(s => s.playerName || s.player)
    ].map(key).filter(Boolean));
    const counts = new Map();
    // Match Admin Team Status: one squad member can qualify for multiple rounds.
    for (const name of squad) {
      const player = people.get(name);
      if (!player || !columns.length) continue;
      const { matchedRules } = window.PlayerCategories.classify(player, event);
      for (const { id, name: label } of columns) {
        if (matchedRules.includes(label)) counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return { team, counts, size: squad.size };
  });
  return { rows, columns };
}
