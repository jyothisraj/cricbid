// =====================================================
// Eminent Super League - Multi-Auction System Backend
// Deploy this as a Google Apps Script Web App
// =====================================================

const EVENTS_SHEET = 'Events';
const TEAMS_SHEET = 'Teams';
const SETTINGS_SHEET = 'Settings';
const AUCTION_LOG_SHEET = 'AuctionLog';
const DRIVE_BASE_FOLDER_ID = '1YdBiEy8ENXQOmuVJy6lxvpDSbQXYOyKn';

// ---- Spreadsheet Menu for Easy 1-Click Authorization ----
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('🏏 CricBid')
      .addItem('🔐 Authorize Google Drive & Test', 'testDriveAuth')
      .addToUi();
  } catch (e) {}
}

// Direct call with write test so Google Apps Script engine detects and prompts for full Drive Write access (https://www.googleapis.com/auth/drive):
function testDriveAuth() {
  const folder = DriveApp.getFolderById(DRIVE_BASE_FOLDER_ID);
  
  // Test write permission: create and trash a small test file so Google requires the full write scope
  const testFile = folder.createFile('.cricbid_auth_test.tmp', 'write_test', MimeType.PLAIN_TEXT);
  testFile.setTrashed(true);

  const msg = 'Drive Full Read & Write access OK! Base folder: ' + folder.getName();
  Logger.log(msg);
  try {
    SpreadsheetApp.getUi().alert('✅ Success', msg, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {}
  return folder.getName();
}

// ---- Initialization: Create sheets and update headers if needed ----
function initSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Events Sheet
  if (!ss.getSheetByName(EVENTS_SHEET)) {
    const es = ss.insertSheet(EVENTS_SHEET);
    es.appendRow([
      'Event Name', 'Event Code', 'Start Date', 'End Date', 
      'Venue', 'Registration Fee', 'Event Contacts', 'Banner URL', 
      'Status', 'Created At', 'Auction Mode', 'Host Club', 'Player Categories'
    ]);
    es.getRange('1:1').setFontWeight('bold');
    
    // Seed default ESL 2026 event
    es.appendRow([
      'Eminent Super League 2026', 'ESL2026', '2026-03-01', '2026-03-31',
      'Sports Arena', 'Free', 'admin@eminentsuperleague.com', 'img/logo-red.png',
      'Live', new Date().toISOString()
    ]);
  }

  // 2. Teams Sheet
  let ts = ss.getSheetByName(TEAMS_SHEET);
  if (!ts) {
    ts = ss.insertSheet(TEAMS_SHEET);
    ts.appendRow(['Team Name', 'Logo URL', 'Owner Name', 'Icon Player', 'Username', 'Password', 'Purse Remaining', 'Max Players', 'EventCode']);
    ts.getRange('1:1').setFontWeight('bold');
  } else {
    // Check if Event Code column exists anywhere in header
    const rawHeaders = ts.getRange('1:1').getValues()[0];
    const cleanHeaders = rawHeaders.map(h => String(h || '').toLowerCase().replace(/[\s_-]/g, ''));
    if (!cleanHeaders.includes('eventcode') && !cleanHeaders.includes('event')) {
      ts.insertColumnBefore(1);
      ts.getRange(1, 1).setValue('Event Code').setFontWeight('bold');
      // Set existing teams to default ESL2026
      const lastRow = ts.getLastRow();
      if (lastRow > 1) {
        for (let r = 2; r <= lastRow; r++) {
          if (!ts.getRange(r, 1).getValue()) {
            ts.getRange(r, 1).setValue('ESL2026');
          }
        }
      }
    }
  }

  // 3. Settings Sheet
  if (!ss.getSheetByName(SETTINGS_SHEET)) {
    const st = ss.insertSheet(SETTINGS_SHEET);
    st.appendRow(['Key', 'Value']);
    st.appendRow(['apps_script_url', '']);
    st.appendRow(['firebase_url', '']);
    st.appendRow(['access_code', 'ESL2026']);
    st.appendRow(['min_player_value', '10000']);
    st.appendRow(['budget_per_team', '1000000']);
    st.appendRow(['max_players_per_team', '11']);
    st.appendRow(['timer_seconds', '30']);
    st.appendRow(['timer_increment', '10']);
    st.appendRow(['auction_status', 'stopped']);
    st.getRange('1:1').setFontWeight('bold');
  }

  // 4. AuctionLog Sheet
  let al = ss.getSheetByName(AUCTION_LOG_SHEET);
  if (!al) {
    al = ss.insertSheet(AUCTION_LOG_SHEET);
    al.appendRow(['Event Code', 'Player Name', 'Status', 'Team', 'Price', 'Timestamp']);
    al.getRange('1:1').setFontWeight('bold');
  } else {
    const headers = al.getRange('1:1').getValues()[0];
    if (headers.length > 0 && headers[0].toString().toLowerCase().trim() !== 'event code') {
      al.insertColumnBefore(1);
      al.getRange(1, 1).setValue('Event Code').setFontWeight('bold');
      const lastRow = al.getLastRow();
      if (lastRow > 1) {
        for (let r = 2; r <= lastRow; r++) {
          if (!al.getRange(r, 1).getValue()) {
            al.getRange(r, 1).setValue('ESL2026');
          }
        }
      }
    }
  }
}

// ---- GET handler ----
function doGet(e) {
  initSheets();
  const params = (e && e.parameter) || {};
  const action = params.action || '';
  const eventCode = params.eventCode || params.eventcode || params.event || '';
  let result;

  try {
    switch (action) {
      case 'publicSponsors': {
        const listing = sponsorFiles_({ action: 'listSponsors', eventCode }, getSettings().settings);
        result = { sponsors: listing.sponsors.map(({ fileId, title, description }) => ({ fileId, title, description })) };
        break;
      }
      case 'getEvents':
        result = getEvents();
        break;
      case 'getTeams':
        result = getTeams(eventCode);
        break;
      case 'getSettings':
        result = getSettings(eventCode);
        break;
      case 'getAuctionLog':
        result = getAuctionLog(eventCode);
        break;
      case 'getPlayers':
        result = getPlayers(eventCode);
        break;
      case 'authenticate':
        result = authenticate(params.username, params.password, eventCode);
        break;
      case 'getDashboard':
        result = getDashboard(params.teamName, eventCode);
        break;
      case 'init':
        result = { success: true, message: 'Sheets initialized for multi-event auctions' };
        break;
      default:
        result = { error: 'Unknown action: ' + action };
    }
  } catch (err) {
    result = { error: err.message };
  }

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---- POST handler ----
function doPost(e) {
  initSheets();
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ error: 'Invalid JSON' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const action = data.action || '';
  let result;

  try {
    switch (action) {
      case 'importPlayers':
        result = importPlayers(data);
        break;
      case 'failCricStats':
      case 'claimCricStats':
      case 'completeCricStats':
        result = statsWorker(data);
        break;
      case 'lookupPlayerContact':
      case 'savePlayerContact':
      case 'lookupCareerBooking':
      case 'saveCareerStats':
        result = playerCareerRequest(data);
        break;
      // Event operations
      case 'addEvent':
        result = addEvent(data);
        break;
      case 'updateEvent':
        result = updateEvent(data);
        break;
      case 'deleteEvent':
        result = deleteEvent(data.eventCode);
        break;

      // Team operations
      case 'addTeam':
        result = saveTeamRoster(data, false);
        break;
      case 'deleteTeam':
        result = deleteTeam(data.teamName, data.eventCode);
        break;
      case 'updateTeam':
        result = saveTeamRoster(data, true);
        break;

      // Player operations
      case 'addPlayer':
        result = addPlayer(data);
        break;
      case 'updatePlayer':
        result = updatePlayer(data);
        break;
      case 'deletePlayer':
        result = deletePlayer(data.playerName || data.name, data.eventCode, data.bookingId);
        break;

      // Settings operations
      case 'updateSettings':
        result = updateSettings(data.settings, data.eventCode);
        break;

      // Auction manager operations
      case 'soldPlayer':
        result = soldPlayer(data);
        break;
      case 'unsoldPlayer':
        result = unsoldPlayer(data);
        break;
      case 'passPlayer':
        result = passPlayer(data);
        break;
      case 'reenterPlayer':
        result = reenterPlayer(data);
        break;
      case 'reenterAllUnsold':
        result = reenterAllUnsold(data.eventCode);
        break;
      case 'setCurrentPlayer':
        result = setCurrentPlayer(data);
        break;
      case 'updateBid':
        result = updateBid(data);
        break;
      case 'resetAuction':
        result = resetAuction(data.eventCode);
        break;
      case 'loadFixture':
      case 'saveFixture':
      case 'drawFixture':
      case 'resetFixture':
        result = manageFixture_(data);
        break;
      case 'listSponsors':
      case 'getSponsorLogo':
      case 'addSponsor':
      case 'editSponsor':
      case 'deleteSponsor':
        result = manageSponsors(data);
        break;
      case 'uploadFile':
        result = uploadFile(data);
        break;

      default:
        result = { error: 'Unknown action: ' + action };
    }
  } catch (err) {
    result = { error: err.message };
  }

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

// ===================== EVENTS =====================

function getEvents() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(EVENTS_SHEET);
  if (!sheet) return { events: [] };
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { events: [] };

  const modeColumn = data[0].indexOf('Auction Mode');
  const hostColumn = data[0].indexOf('Host Club');
  const categoriesColumn = data[0].indexOf('Player Categories');
  const events = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0] && !row[1]) continue;
    events.push({
      eventName: String(row[0] || '').trim(),
      eventCode: String(row[1] || '').trim().toUpperCase(),
      startDate: row[2] ? formatDate(row[2]) : '',
      endDate: row[3] ? formatDate(row[3]) : '',
      venue: String(row[4] || '').trim(),
      registrationFee: String(row[5] || '').trim(),
      eventContacts: String(row[6] || '').trim(),
      bannerUrl: String(row[7] || '').trim(),
      status: String(row[8] || 'Active').trim(),
      cutoffDate: formatDate(row[data[0].indexOf('Cutoff Date')] || ''),
      hostClub: String(row[hostColumn] || '').trim(),
      ...readOpenRoundOrder(row[data[0].indexOf('Open Round Order')]),
      playerCategories: readPlayerCategories(row[categoriesColumn]),
      auctionMode: row[modeColumn] === 'offline' ? 'offline' : 'online',
      createdAt: row[9] || ''
    });
  }
  return { events };
}

function formatDate(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val);
}

function readOpenRoundOrder(raw) {
  if (!raw) return {};
  try { return { openRoundOrder: JSON.parse(raw) }; }
  catch { return {}; }
}

function readPlayerCategories(raw) {
  if (!raw) return [];
  try {
    const rules = JSON.parse(raw);
    return Array.isArray(rules) ? rules : [];
  } catch (error) {
    console.warn('Invalid Player Categories cell: ' + error.message);
    return [];
  }
}

function eventColumn(sheet, header) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const index = headers.indexOf(header);
  if (index >= 0) return index + 1;
  const column = headers.length + 1;
  sheet.getRange(1, column).setValue(header);
  return column;
}

function addEvent(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(EVENTS_SHEET);
  const code = (data.eventCode || '').trim().toUpperCase();
  if (!code) return { error: 'Event code is required' };
  if (!data.eventName) return { error: 'Event name is required' };

  const existing = getEvents().events;
  for (const ev of existing) {
    if (ev.eventCode === code) return { error: 'Event code "' + code + '" already exists' };
  }

  const modeColumn = eventColumn(sheet, 'Auction Mode');
  const row = [
    data.eventName || '',
    code,
    data.startDate || '',
    data.endDate || '',
    data.venue || '',
    data.registrationFee || '',
    data.eventContacts || '',
    data.bannerUrl || '',
    data.status || 'Active',
    new Date().toISOString()
  ];
  while (row.length < modeColumn) row.push('');
  row[modeColumn - 1] = data.auctionMode === 'offline' ? 'offline' : 'online';
  row[eventColumn(sheet, 'Cutoff Date') - 1] = data.cutoffDate || '';
  row[eventColumn(sheet, 'Host Club') - 1] = String(data.hostClub || '').trim();
  row[eventColumn(sheet, 'Open Round Order') - 1] = JSON.stringify(data.openRoundOrder || {});
  row[eventColumn(sheet, 'Player Categories') - 1] = JSON.stringify(data.playerCategories || []);
  sheet.appendRow(Array.from(row, value => value ?? ''));

  return { success: true, eventCode: code };
}

function updateEvent(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(EVENTS_SHEET);
  const code = (data.eventCode || '').trim().toUpperCase();
  const rows = sheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1] || '').trim().toUpperCase() === code) {
      const rowIdx = i + 1;
      if (data.eventName !== undefined) sheet.getRange(rowIdx, 1).setValue(data.eventName);
      if (data.startDate !== undefined) sheet.getRange(rowIdx, 3).setValue(data.startDate);
      if (data.endDate !== undefined) sheet.getRange(rowIdx, 4).setValue(data.endDate);
      if (data.venue !== undefined) sheet.getRange(rowIdx, 5).setValue(data.venue);
      if (data.registrationFee !== undefined) sheet.getRange(rowIdx, 6).setValue(data.registrationFee);
      if (data.eventContacts !== undefined) sheet.getRange(rowIdx, 7).setValue(data.eventContacts);
      if (data.bannerUrl !== undefined) sheet.getRange(rowIdx, 8).setValue(data.bannerUrl);
      if (data.status !== undefined) sheet.getRange(rowIdx, 9).setValue(data.status);
      if (data.cutoffDate !== undefined) sheet.getRange(rowIdx,eventColumn(sheet,'Cutoff Date')).setValue(data.cutoffDate);
      if (data.hostClub !== undefined) sheet.getRange(rowIdx, eventColumn(sheet, 'Host Club')).setValue(String(data.hostClub).trim());
      if (data.openRoundOrder !== undefined) sheet.getRange(rowIdx, eventColumn(sheet, 'Open Round Order')).setValue(JSON.stringify(data.openRoundOrder));
      if (data.playerCategories !== undefined) {
        sheet.getRange(rowIdx, eventColumn(sheet, 'Player Categories')).setValue(JSON.stringify(data.playerCategories));
      }
      if (data.auctionMode !== undefined) {
        sheet.getRange(rowIdx, eventColumn(sheet, 'Auction Mode')).setValue(data.auctionMode === 'offline' ? 'offline' : 'online');
      }
      return { success: true };
    }
  }
  return { error: 'Event not found: ' + code };
}

function deleteEvent(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(EVENTS_SHEET);
  const code = (eventCode || '').trim().toUpperCase();
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1] || '').trim().toUpperCase() === code) {
      sheet.deleteRow(i + 1);
      return { success: true };
    }
  }
  return { error: 'Event not found' };
}

// ===================== TEAMS =====================

function getTeams(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(TEAMS_SHEET);
  if (!sheet) return { teams: [] };
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { teams: [] };

  const rawHeaders = data[0].map(h => String(h || '').trim());
  const colMap = {};
  for (let c = 0; c < rawHeaders.length; c++) {
    const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
    if (k) colMap[k] = c;
  }

  const getCol = (names, fallbackIdx) => {
    for (const n of names) {
      if (colMap[n] !== undefined) return colMap[n];
    }
    return fallbackIdx;
  };

  const cTeam = getCol(['teamname', 'team'], 0);
  const cLogo = getCol(['logourl', 'logo'], 1);
  const cOwner = getCol(['ownername', 'owner'], 2);
  const cIcon = getCol(['iconplayer', 'icon'], 3);
  const cUser = getCol(['username', 'user'], 4);
  const cPass = getCol(['password', 'pass'], 5);
  const cPurse = getCol(['purseremaining', 'purse', 'budget'], 6);
  const cMax = getCol(['maxplayers', 'maxplayer'], 7);
  const cEvent = getCol(['eventcode', 'event'], colMap['eventcode'] !== undefined ? colMap['eventcode'] : (colMap['event'] !== undefined ? colMap['event'] : -1));
  const cRetained = getCol(['retainedplayer', 'retained', 'retainedplayers'], -1);

  const filterCode = (eventCode || '').trim().toUpperCase();
  const teams = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const teamName = String(row[cTeam] || '').trim();
    if (!teamName) continue;

    const rowEvCode = cEvent !== -1 ? String(row[cEvent] || '').trim().toUpperCase() : '';
    const effectiveEvCode = rowEvCode || 'ESL2026';

    if (filterCode && filterCode !== 'ALL' && effectiveEvCode !== filterCode) continue;

    teams.push({
      eventCode: effectiveEvCode,
      teamName: teamName,
      logoUrl: row[cLogo] || '',
      ownerName: row[cOwner] || '',
      iconPlayer: row[cIcon] || '',
      iconPlayers: String(row[colMap.iconplayers] || row[cIcon] || '').split(',').map(n => n.trim()).filter(Boolean),
      initialPurse: row[colMap.initialpurse] ?? '',
      retainedPlayer: cRetained !== -1 ? (row[cRetained] || '') : '',
      username: row[cUser] || '',
      password: row[cPass] || '',
      purseRemaining: parseFloat(row[cPurse]) || 0,
      maxPlayers: parseInt(row[cMax]) || 11
    });
  }
  return { teams };
}

function saveTeamRoster(data, editing) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { rejected: true, error: 'Another team is being saved. Please try again.' };
  try {
    const eventCode = String(data.newEventCode || data.eventCode || 'ESL2026').trim().toUpperCase();
    const originalCode = String(data.originalEventCode || data.eventCode || 'ESL2026').trim().toUpperCase();
    const originalName = String(data.originalName || data.teamName || '').trim().toLowerCase();
    const names = team => [
      ...String(team.ownerName || '').split(','),
      ...(Array.isArray(team.iconPlayers) ? team.iconPlayers : String(team.iconPlayer || '').split(',')),
      ...String(team.retainedPlayer || '').split(',')
    ].map(n => n.trim().toLowerCase()).filter(Boolean);
    const requested = new Set(names(data));
    for (const team of getTeams().teams) {
      if (team.eventCode !== eventCode && team.eventCode !== 'ALL' && eventCode !== 'ALL') continue;
      if (editing && team.eventCode === originalCode && team.teamName.toLowerCase() === originalName) continue;
      const conflict = names(team).find(name => requested.has(name));
      if (conflict) return { rejected: true, error: conflict + ' is already assigned to ' + team.teamName + '.' };
    }
    if (data.initialPurse != null && data.initialPurse !== '' &&
        (!Number.isSafeInteger(Number(data.initialPurse)) || Number(data.initialPurse) < 0)) {
      return { rejected: true, error: 'Enter an initial purse in whole rupees, zero or higher.' };
    }
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TEAMS_SHEET);
    ensureTeamRosterColumns(sheet);
    const result = editing ? updateTeam(data) : addTeam(data);
    SpreadsheetApp.flush();
    return result.error ? { ...result, rejected: true } : result;
  } finally {
    lock.releaseLock();
  }
}

function ensureTeamRosterColumns(sheet) {
  // Append optional team fields after existing columns so legacy sheets keep their layout.
  const teamHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(h => String(h).toLowerCase().replace(/[\s_-]/g, ''));
  for (const [label, keys] of [
    ['Initial Purse', ['initialpurse']],
    ['Icon Players', ['iconplayers']],
    ['Retained Players', ['retainedplayer', 'retainedplayers', 'retained']]
  ]) {
    if (!keys.some(key => teamHeaders.includes(key))) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue(label);
    }
  }
}

function addTeam(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(TEAMS_SHEET);
  const eventCode = (data.eventCode || 'ESL2026').trim().toUpperCase();
  const settings = getSettings(eventCode).settings;
  const budget = parseFloat(settings.budget_per_team) || 1000000;
  const maxP = parseInt(settings.max_players_per_team) || 11;

  // Check for duplicate team name or username within the same event
  const existing = getTeams(eventCode).teams;
  for (const t of existing) {
    if (t.teamName.toLowerCase() === (data.teamName || '').toLowerCase().trim()) {
      return { error: 'Team name already exists in this event (' + eventCode + ')' };
    }
    if (t.username.toLowerCase() === (data.username || '').toLowerCase().trim()) {
      return { error: 'Username already exists' };
    }
  }

  const rawHeaders = sheet.getRange('1:1').getValues()[0].map(h => String(h || '').trim());
  let evColIdx = -1;
  for (let c = 0; c < rawHeaders.length; c++) {
    const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
    if (k === 'eventcode' || k === 'event') {
      evColIdx = c;
      break;
    }
  }

  // If no EventCode column exists in headers, append it at the end
  if (evColIdx === -1) {
    const lastCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, lastCol).setValue('EventCode').setFontWeight('bold');
    evColIdx = lastCol - 1;
    rawHeaders.push('EventCode');
  }

  const newRow = new Array(rawHeaders.length).fill('');
  for (let c = 0; c < rawHeaders.length; c++) {
    const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
    if (k === 'teamname' || k === 'team') newRow[c] = data.teamName || '';
    else if (k === 'logourl' || k === 'logo') newRow[c] = data.logoUrl || '';
    else if (k === 'ownername' || k === 'owner') newRow[c] = data.ownerName || '';
    else if (k === 'iconplayer' || k === 'icon') newRow[c] = data.iconPlayer || '';
    else if (k === 'retainedplayer' || k === 'retained' || k === 'retainedplayers') newRow[c] = data.retainedPlayer || '';
    else if (k === 'initialpurse') newRow[c] = data.initialPurse ?? '';
    else if (k === 'iconplayers') newRow[c] = (data.iconPlayers || []).join(', ');
    else if (k === 'username' || k === 'user') newRow[c] = data.username || '';
    else if (k === 'password' || k === 'pass') newRow[c] = data.password || '';
    else if (k === 'purseremaining' || k === 'purse' || k === 'budget') newRow[c] = (data.purseRemaining !== undefined && data.purseRemaining !== '') ? data.purseRemaining : budget;
    else if (k === 'maxplayers' || k === 'maxplayer') newRow[c] = maxP;
    else if (k === 'eventcode' || k === 'event') newRow[c] = eventCode;
  }

  sheet.appendRow(newRow);
  return { success: true };
}

function deleteTeam(teamName, eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(TEAMS_SHEET);
  const data = sheet.getDataRange().getValues();
  const filterCode = (eventCode || '').trim().toUpperCase();

  const rawHeaders = data[0].map(h => String(h || '').trim());
  let evColIdx = -1;
  let teamColIdx = 0;
  for (let c = 0; c < rawHeaders.length; c++) {
    const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
    if (k === 'eventcode' || k === 'event') evColIdx = c;
    if (k === 'teamname' || k === 'team') teamColIdx = c;
  }

  for (let i = 1; i < data.length; i++) {
    const tName = String(data[i][teamColIdx] || '').trim().toLowerCase();
    const rowCode = evColIdx !== -1 ? (String(data[i][evColIdx] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';

    if (tName === (teamName || '').toLowerCase().trim()) {
      if (!filterCode || filterCode === 'ALL' || rowCode === filterCode) {
        sheet.deleteRow(i + 1);
        return { success: true };
      }
    }
  }
  return { error: 'Team not found' };
}

function updateTeam(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(TEAMS_SHEET);
  const rows = sheet.getDataRange().getValues();
  const filterCode = (data.originalEventCode || data.eventCode || '').trim().toUpperCase();

  const rawHeaders = rows[0].map(h => String(h || '').trim());
  const colMap = {};
  for (let c = 0; c < rawHeaders.length; c++) {
    const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
    if (k) colMap[k] = c;
  }

  const teamColIdx = colMap['teamname'] !== undefined ? colMap['teamname'] : (colMap['team'] !== undefined ? colMap['team'] : 0);
  const evColIdx = colMap['eventcode'] !== undefined ? colMap['eventcode'] : (colMap['event'] !== undefined ? colMap['event'] : -1);

  for (let i = 1; i < rows.length; i++) {
    const tName = String(rows[i][teamColIdx] || '').trim().toLowerCase();
    const rowCode = evColIdx !== -1 ? (String(rows[i][evColIdx] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';

    if (tName === (data.originalName || data.teamName || '').toLowerCase().trim()) {
      if (!filterCode || rowCode === filterCode) {
        const rowIdx = i + 1;
        const setVal = (keys, val) => {
          if (val === undefined) return;
          for (const k of keys) {
            if (colMap[k] !== undefined) {
              sheet.getRange(rowIdx, colMap[k] + 1).setValue(val);
              return;
            }
          }
        };
        setVal(['teamname', 'team'], data.teamName);
        setVal(['initialpurse'], data.initialPurse);
        setVal(['iconplayers'], Array.isArray(data.iconPlayers) ? data.iconPlayers.join(', ') : (data.iconPlayer !== undefined ? data.iconPlayer : undefined));
        setVal(['logourl', 'logo'], data.logoUrl);
        setVal(['ownername', 'owner'], data.ownerName);
        setVal(['iconplayer', 'icon'], data.iconPlayer);
        setVal(['retainedplayer', 'retained', 'retainedplayers'], data.retainedPlayer);
        setVal(['username', 'user'], data.username);
        setVal(['password', 'pass'], data.password);
        setVal(['purseremaining', 'purse'], data.purseRemaining);
        setVal(['maxplayers', 'maxplayer'], data.maxPlayers);
        setVal(['eventcode', 'event'], data.newEventCode || data.eventCode);
        return { success: true };
      }
    }
  }
  return { error: 'Team not found' };
}


// ===================== SETTINGS =====================

function getSettings(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SETTINGS_SHEET);
  const data = sheet.getDataRange().getValues();
  const settings = {};
  const evPrefix = (eventCode || '').trim().toUpperCase();

  for (let i = 1; i < data.length; i++) {
    const key = String(data[i][0] || '');
    const val = data[i][1] !== undefined ? String(data[i][1]) : '';
    if (key) {
      settings[key] = val;
      // Also look for event-prefixed overrides e.g. ESL2026_budget_per_team
      if (evPrefix && key.startsWith(evPrefix + '_')) {
        const cleanKey = key.substring(evPrefix.length + 1);
        settings[cleanKey] = val;
      }
    }
  }
  return { settings };
}

function updateSettings(newSettings, eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SETTINGS_SHEET);
  const data = sheet.getDataRange().getValues();
  const evPrefix = (eventCode || '').trim().toUpperCase();

  for (const rawKey of Object.keys(newSettings)) {
    // If eventCode given and key is budget/timer etc, store with prefix or standard
    const key = rawKey;
    let found = false;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === key) {
        sheet.getRange(i + 1, 2).setValue(newSettings[rawKey]);
        data[i][1] = newSettings[rawKey];
        found = true;
        break;
      }
    }
    if (!found) {
      sheet.appendRow([key, newSettings[rawKey]]);
    }
  }

  // If budget changed, update all teams' purse for this event
  if (newSettings.budget_per_team !== undefined) {
    updateAllTeamPurses(eventCode);
  }

  return { success: true };
}

function updateAllTeamPurses(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const settings = getSettings(eventCode).settings;
  const budget = parseFloat(settings.budget_per_team) || 1000000;
  const log = getAuctionLog(eventCode).log;
  const minPlayerVal = Number(settings.min_player_value) || 10000;
  const prices = new Map();
  for (const player of getPlayers(eventCode).players) {
    const fields = {};
    for (const [header, value] of Object.entries(player)) {
      fields[header.toLowerCase().replace(/[\s_-]/g, '')] = value;
    }
    const name = String(fields.name || fields.playername || fields.fullname || '').trim().toLowerCase();
    if (name) prices.set(name, Number(String(fields.baseprice || fields.basevalue || '').replace(/,/g, '')) || minPlayerVal);
  }
  const teamSheet = ss.getSheetByName(TEAMS_SHEET);
  const rows = teamSheet.getDataRange().getValues();
  const headers = rows[0].map(h => String(h || '').toLowerCase().replace(/[\s_-]/g, ''));
  const teamCol = headers.findIndex(k => ['teamname', 'team'].includes(k));
  const purseCol = headers.findIndex(k => ['purseremaining', 'purse', 'budget'].includes(k));
  const eventCol = headers.findIndex(k => ['eventcode', 'event'].includes(k));
  const retainedCol = headers.findIndex(k => ['retainedplayer', 'retainedplayers', 'retained'].includes(k));
  const initialCol = headers.indexOf('initialpurse');
  const filterCode = (eventCode || '').trim().toUpperCase();
  if (teamCol < 0 || purseCol < 0) return;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const code = String(row[eventCol] || 'ESL2026').trim().toUpperCase();
    if (filterCode && filterCode !== code) continue;
    const spent = log.filter(l => l.eventCode === code && l.team === row[teamCol] && l.status === 'Sold')
      .reduce((sum, l) => sum + Number(l.price || 0), 0);
    const retained = String(row[retainedCol] || '').split(',').map(n => n.trim().toLowerCase()).filter(Boolean);
    const deduction = retained.reduce((sum, name) => sum + (prices.get(name) || minPlayerVal), 0);
    const initial = row[initialCol];
    const starting = initial === '' || initial == null ? budget : Number(initial);
    teamSheet.getRange(i + 1, purseCol + 1).setValue(Math.max(0, starting - deduction - spent));
  }
}


// ===================== AUCTION LOG =====================

function getAuctionLog(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(AUCTION_LOG_SHEET);
  if (!sheet) return { log: [] };
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { log: [] };

  const hasEventCodeCol = String(data[0][0] || '').trim().toLowerCase() === 'event code';
  const filterCode = (eventCode || '').trim().toUpperCase();
  const offset = hasEventCodeCol ? 1 : 0;

  const logEntries = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const rowCode = hasEventCodeCol ? String(row[0] || '').trim().toUpperCase() : '';
    if (filterCode && rowCode && rowCode !== filterCode) continue;

    const playerName = row[offset + 0] || '';
    if (!playerName) continue;

    logEntries.push({
      eventCode: rowCode || filterCode || 'ESL2026',
      playerName: playerName,
      status: row[offset + 1] || '',
      team: row[offset + 2] || '',
      price: parseFloat(row[offset + 3]) || 0,
      roundId: row[data[0].indexOf('Round ID')] || '',
      roundPass: Number(row[data[0].indexOf('Round Pass')]) || 1,
      timestamp: row[offset + 4] || ''
    });
  }
  return { log: logEntries };
}

function soldPlayer(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const logSheet = ss.getSheetByName(AUCTION_LOG_SHEET);
  const eventCode = (data.eventCode || 'ESL2026').trim().toUpperCase();

  // Remove existing entry for this player if re-auctioning
  removePlayerFromLog(data.playerName, eventCode);

  const hasEventCodeCol = String(logSheet.getRange('A1').getValue() || '').trim().toLowerCase() === 'event code';
  const sale = [data.playerName, 'Sold', data.teamName, parseFloat(data.price) || 0, new Date().toISOString()];
  if (hasEventCodeCol) sale.unshift(eventCode);
  if (data.roundId) {
    sale[eventColumn(logSheet, 'Round ID') - 1] = data.roundId;
    sale[eventColumn(logSheet, 'Round Pass') - 1] = Number(data.roundPass) || 1;
  }
  logSheet.appendRow(Array.from(sale, value => value ?? ''));

  // Deduct team purse
  const teamSheet = ss.getSheetByName(TEAMS_SHEET);
  const rows = teamSheet.getDataRange().getValues();
  const rawHeaders = rows[0].map(h => String(h || '').trim());
  let evColIdx = -1;
  let teamColIdx = 0;
  let purseColIdx = 6;
  for (let c = 0; c < rawHeaders.length; c++) {
    const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
    if (k === 'eventcode' || k === 'event') evColIdx = c;
    if (k === 'teamname' || k === 'team') teamColIdx = c;
    if (k === 'purseremaining' || k === 'purse' || k === 'budget') purseColIdx = c;
  }

  for (let i = 1; i < rows.length; i++) {
    const tName = String(rows[i][teamColIdx] || '').trim().toLowerCase();
    const rowCode = evColIdx !== -1 ? (String(rows[i][evColIdx] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';
    if (tName === (data.teamName || '').toLowerCase().trim() && (!eventCode || eventCode === 'ALL' || rowCode === eventCode)) {
      const currentPurse = parseFloat(rows[i][purseColIdx]) || 0;
      teamSheet.getRange(i + 1, purseColIdx + 1).setValue(currentPurse - (parseFloat(data.price) || 0));
      break;
    }
  }

  // Clear current player from settings
  updateSettings({
    current_player_index: '',
    current_player_name: '',
    current_bid: '0',
    current_bidder: '',
    auction_status: 'waiting'
  }, eventCode);

  return { success: true };
}

function unsoldPlayer(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const logSheet = ss.getSheetByName(AUCTION_LOG_SHEET);
  const eventCode = (data.eventCode || 'ESL2026').trim().toUpperCase();

  removePlayerFromLog(data.playerName, eventCode);

  const hasEventCodeCol = String(logSheet.getRange('A1').getValue() || '').trim().toLowerCase() === 'event code';
  const row = [data.playerName, 'Unsold', '', 0, new Date().toISOString()];
  if (hasEventCodeCol) row.unshift(eventCode);
  if (data.roundId) {
    row[eventColumn(logSheet, 'Round ID') - 1] = data.roundId;
    row[eventColumn(logSheet, 'Round Pass') - 1] = Number(data.roundPass) || 1;
  }
  logSheet.appendRow(Array.from(row, value => value ?? ''));

  updateSettings({
    current_player_index: '',
    current_player_name: '',
    current_bid: '0',
    current_bidder: '',
    auction_status: 'waiting'
  }, eventCode);

  return { success: true };
}

function passPlayer(data) {
  return unsoldPlayer(data);
}

function reenterPlayer(data) {
  const eventCode = (data.eventCode || '').trim().toUpperCase();
  removePlayerFromLog(data.playerName, eventCode);
  return { success: true };
}

function reenterAllUnsold(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(AUCTION_LOG_SHEET);
  const rows = sheet.getDataRange().getValues();
  const hasEventCodeCol = String(rows[0][0] || '').trim().toLowerCase() === 'event code';
  const filterCode = (eventCode || '').trim().toUpperCase();
  const statusCol = hasEventCodeCol ? 2 : 1;

  let count = 0;
  for (let i = rows.length - 1; i >= 1; i--) {
    const rowCode = hasEventCodeCol ? String(rows[i][0] || '').trim().toUpperCase() : '';
    if (filterCode && rowCode && rowCode !== filterCode) continue;

    if (rows[i][statusCol] === 'Unsold') {
      sheet.deleteRow(i + 1);
      count++;
    }
  }
  return { success: true, count: count };
}

function removePlayerFromLog(playerName, eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(AUCTION_LOG_SHEET);
  const data = sheet.getDataRange().getValues();
  const hasEventCodeCol = String(data[0][0] || '').trim().toLowerCase() === 'event code';
  const filterCode = (eventCode || '').trim().toUpperCase();
  const nameCol = hasEventCodeCol ? 1 : 0;
  const statusCol = hasEventCodeCol ? 2 : 1;
  const teamCol = hasEventCodeCol ? 3 : 2;
  const priceCol = hasEventCodeCol ? 4 : 3;

  for (let i = data.length - 1; i >= 1; i--) {
    const rowCode = hasEventCodeCol ? String(data[i][0] || '').trim().toUpperCase() : '';
    if (filterCode && rowCode && rowCode !== filterCode) continue;

    if (data[i][nameCol] === playerName) {
      // Restore purse if was sold
      if (data[i][statusCol] === 'Sold' && data[i][teamCol]) {
        const teamSheet = ss.getSheetByName(TEAMS_SHEET);
        const teamRows = teamSheet.getDataRange().getValues();
        const rawHeaders = teamRows[0].map(h => String(h || '').trim());
        let evColIdx = -1;
        let teamColIdx = 0;
        let purseColIdx = 6;
        for (let c = 0; c < rawHeaders.length; c++) {
          const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
          if (k === 'eventcode' || k === 'event') evColIdx = c;
          if (k === 'teamname' || k === 'team') teamColIdx = c;
          if (k === 'purseremaining' || k === 'purse' || k === 'budget') purseColIdx = c;
        }

        for (let j = 1; j < teamRows.length; j++) {
          const tName = String(teamRows[j][teamColIdx] || '').trim().toLowerCase();
          const rowCode = evColIdx !== -1 ? (String(teamRows[j][evColIdx] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';
          if (tName === String(data[i][teamCol]).trim().toLowerCase() && (!eventCode || eventCode === 'ALL' || rowCode === eventCode)) {
            const cur = parseFloat(teamRows[j][purseColIdx]) || 0;
            teamSheet.getRange(j + 1, purseColIdx + 1).setValue(cur + (parseFloat(data[i][priceCol]) || 0));
            break;
          }
        }
      }
      sheet.deleteRow(i + 1);
    }
  }
}

function setCurrentPlayer(data) {
  return updateSettings({
    current_player_index: String(data.playerIndex || ''),
    current_player_name: data.playerName || '',
    current_bid: String(data.basePrice || '0'),
    current_bidder: '',
    auction_status: 'bidding'
  }, data.eventCode);
}

function updateBid(data) {
  return updateSettings({
    current_bid: String(data.bid || '0'),
    current_bidder: data.teamName || ''
  }, data.eventCode);
}

// ===================== PLAYERS =====================

function getPlayers(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { players: [], headers: [] };

  const headers = data[0].map(h => String(h).trim());
  const filterCode = (eventCode || '').trim().toUpperCase();

  // Find eventcode column if exists
  let eventCodeColIdx = -1;
  headers.forEach((h, idx) => {
    const clean = h.toLowerCase().replace(/[\s_-]/g, '');
    if (clean === 'eventcode' || clean === 'event') {
      eventCodeColIdx = idx;
    }
  });

  const players = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const player = {};
    let hasData = false;

    // Filter by eventCode if column exists
    if (filterCode && filterCode !== 'ALL') {
      const rowEvCode = (eventCodeColIdx !== -1 ? String(row[eventCodeColIdx] || '').trim().toUpperCase() : '') || 'ESL2026';
      if (rowEvCode !== 'ALL' && rowEvCode !== filterCode) {
        continue;
      }
    }

    headers.forEach((h, idx) => {
      const val = row[idx] !== null && row[idx] !== undefined ? (row[idx] instanceof Date ? formatDate(row[idx]) : String(row[idx])) : '';
      player[h] = val;
      if (val.trim()) hasData = true;
    });

    if (hasData) players.push(player);
  }
  return { players, headers };
}

function ensurePlayerProfileColumns(sheet, data) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(h => String(h).toLowerCase().replace(/[\s_-]/g, ''));
  for (const [label, aliases] of [
    ['Base Price', ['baseprice', 'basevalue']],
    ...careerFields.map(([label, ...aliases]) => [label, [label, ...aliases].map(careerKey)]),
    ['CricHeroes Profile Link', ['cricheroesprofilelink','cricheroesurl','cricheroesprofile','cricheroeslink','cricheroesprofileurl','cricheroes','cricherosprofilelink']],
    ['Age', ['age']],
    ['Auction Player',['auctionplayer']],
    ['Player Category',['playercategory','category']],
    ['Date of Birth',['dateofbirth','dob','birthdate']],
    ['Cricketing Profile', ['cricketingprofile', 'cricketprofile', 'playingrole', 'playerrole', 'role']]
  ]) {
    if ((data[label] || (label === 'Base Price' && Number(data.basePrice) > 0)) && !aliases.some(key => headers.includes(key))) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue(label);
    }
  }
}

function addPlayer(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
  if (typeof data['CricHeroes Profile Link'] === 'string') data['CricHeroes Profile Link'] = data['CricHeroes Profile Link'].trim().replace(/[.,]+$/, '');
  if (data['CricHeroes Profile Link'] !== undefined && data['CricHeroes Profile Link'] !== '' &&
      !/^https:\/\/(?:(?:www\.)?cricheroes\.com\/player-profile\/\d+(?:\/[\w.%@~-]+){0,2}|chshare\.link\/player\/[\w-]+)\/?(?:[?#][^\s]*)?$/i.test(data['CricHeroes Profile Link'])) {
    throw Error('Enter a valid CricHeroes player link.');
  }
  ensurePlayerProfileColumns(sheet, data);
  const lastCol = Math.max(1, sheet.getLastColumn());
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
  
  const colMap = {};
  headers.forEach((h, idx) => {
    colMap[h.toLowerCase().replace(/[\s_-]/g, '')] = idx;
  });

  const row = new Array(headers.length).fill('');
  const setVal = (keys, val) => {
    for (const k of keys) {
      if (colMap[k] !== undefined) {
        row[colMap[k]] = val !== undefined && val !== null ? val : '';
        return;
      }
    }
  };

  setVal(['eventcode', 'event'], (data.eventCode || 'ESL2026').trim().toUpperCase());
  setVal(['name', 'playername', 'player'], data.name || data.playerName || '');
  setVal(['club', 'clubname', 'cricketclub'], data.club ?? data.category ?? '');
  setVal(['age'], data.Age);
  setVal(['cricheroesprofilelink','cricheroesurl','cricheroesprofile','cricheroeslink','cricheroesprofileurl','cricheroes','cricherosprofilelink'], data['CricHeroes Profile Link']);
  if (data['Auction Player'] !== undefined) setVal(['auctionplayer'], data['Auction Player'] || 'Active');
  setVal(['playercategory','category'], data['Player Category']);
  setVal(['dateofbirth','dob','birthdate'], data['Date of Birth']);
  setVal(['cricketingprofile', 'cricketprofile', 'playingrole', 'playerrole', 'role'], data['Cricketing Profile']);
  setVal(['mobilenumber', 'mobile', 'phone'], data.mobileNumber || data.mobile || '');
  setVal(['ticketname', 'ticket'], data.ticketName || 'PLAYER REGISTRATION');
  setVal(['ticketprice', 'price'], data.ticketPrice || data.price || '');
  setVal(['baseprice', 'base_price', 'basevalue'], data.basePrice ?? data.baseValue ?? '');
  setVal(['status'], data.status || '');
  setVal(['bookingid', 'id'], data.bookingId || String(Date.now()).slice(-6));
  setVal(['battingprofile', 'battingstyle'], data.battingProfile || data.battingStyle || '');
  setVal(['battingposition', 'position'], data.battingPosition || '');
  setVal(['bowlingprofile', 'bowlingstyle'], data.bowlingProfile || data.bowlingStyle || '');
  setVal(['areyouawicketkeeper?', 'areyouawicketkeeper', 'wicketkeeper', 'wk'], data.wicketKeeper || data.isWicketKeeper || 'No');
  setVal(['photo', 'image', 'photourl'], data.photo || data.photoUrl || '');
  setVal(['matches'], data.matches || '');
  setVal(['runs'], data.runs || '');
  setVal(["100's", '100s', 'hundreds'], data.hundreds || data["100's"] || '');
  setVal(["50's", '50s', 'fifties'], data.fifties || data["50's"] || '');
  setVal(["30's", '30s', 'thirties'], data.thirties || data["30's"] || '');
  setVal(['sr', 'strikerate'], data.sr || data.strikeRate || '');
  setVal(['avg', 'average'], data.avg || data.average || '');
  setVal(['wickets'], data.wickets || '');
  setVal(['5wkts', '5wickets'], data.fiveWickets || data['5 Wkts'] || '');
  setVal(['3wkts', '3wickets'], data.threeWickets || data['3 Wkts'] || '');
  setVal(['economy', 'econ'], data.economy || '');

  for (const [label, ...aliases] of careerFields) {
    if (data[label] !== undefined) setVal([label, ...aliases].map(careerKey), data[label]);
  }
  sheet.appendRow(row);
  return { success: true, message: 'Player added successfully', player: data };
}

function updatePlayer(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
  if (typeof data['CricHeroes Profile Link'] === 'string') data['CricHeroes Profile Link'] = data['CricHeroes Profile Link'].trim().replace(/[.,]+$/, '');
  if (data['CricHeroes Profile Link'] !== undefined && data['CricHeroes Profile Link'] !== '' &&
      !/^https:\/\/(?:(?:www\.)?cricheroes\.com\/player-profile\/\d+(?:\/[\w.%@~-]+){0,2}|chshare\.link\/player\/[\w-]+)\/?(?:[?#][^\s]*)?$/i.test(data['CricHeroes Profile Link'])) {
    throw Error('Enter a valid CricHeroes player link.');
  }
  ensurePlayerProfileColumns(sheet, data);
  const allRows = sheet.getDataRange().getValues();
  if (allRows.length <= 1) return { error: 'No player data found' };

  const headers = allRows[0].map(h => String(h || '').trim());
  const colMap = {};
  headers.forEach((h, idx) => {
    colMap[h.toLowerCase().replace(/[\s_-]/g, '')] = idx;
  });

  const nameCol = colMap['name'] !== undefined ? colMap['name'] : (colMap['playername'] !== undefined ? colMap['playername'] : 1);
  const evCol = colMap['eventcode'] !== undefined ? colMap['eventcode'] : (colMap['event'] !== undefined ? colMap['event'] : -1);

  const origName = (data.origName || data.name || data.playerName || '').trim().toLowerCase();
  const targetEv = (data.eventCode || 'ESL2026').trim().toUpperCase();

  let foundRowIdx = -1;
  for (let i = 1; i < allRows.length; i++) {
    const rowName = String(allRows[i][nameCol] || '').trim().toLowerCase();
    const rowEv = evCol !== -1 ? (String(allRows[i][evCol] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';
    if (rowName === origName && (targetEv === 'ALL' || rowEv === targetEv || rowEv === 'ALL')) {
      foundRowIdx = i + 1; // 1-based row index in sheet
      break;
    }
  }

  if (foundRowIdx === -1) {
    return { error: 'Player "' + (data.origName || data.name) + '" not found in sheet' };
  }

  const setCell = (keys, val) => {
    for (const k of keys) {
      if (colMap[k] !== undefined && val !== undefined) {
        sheet.getRange(foundRowIdx, colMap[k] + 1).setValue(val);
        return;
      }
    }
  };

  if (data.name || data.playerName) setCell(['name', 'playername', 'player'], data.name || data.playerName);
  if (data.eventCode) setCell(['eventcode', 'event'], data.eventCode.trim().toUpperCase());
  setCell(['club', 'clubname', 'cricketclub'], data.club ?? data.category);
  setCell(['age'], data.Age);
  setCell(['cricheroesprofilelink','cricheroesurl','cricheroesprofile','cricheroeslink','cricheroesprofileurl','cricheroes','cricherosprofilelink'], data['CricHeroes Profile Link']);
  if (data['Auction Player'] !== undefined) setCell(['auctionplayer'], data['Auction Player'] || 'Active');
  setCell(['playercategory','category'], data['Player Category']);
  setCell(['dateofbirth','dob','birthdate'], data['Date of Birth']);
  setCell(['cricketingprofile', 'cricketprofile', 'playingrole', 'playerrole', 'role'], data['Cricketing Profile']);
  if (data.mobileNumber || data.mobile) setCell(['mobilenumber', 'mobile', 'phone'], data.mobileNumber || data.mobile);
  if (data.ticketName) setCell(['ticketname', 'ticket'], data.ticketName);
  if (data.ticketPrice || data.price) setCell(['ticketprice', 'price'], data.ticketPrice || data.price);
  if (data.basePrice !== undefined || data.baseValue !== undefined) setCell(['baseprice', 'base_price', 'basevalue'], data.basePrice ?? data.baseValue);
  if (data.status !== undefined) setCell(['status'], data.status);
  if (data.battingProfile || data.battingStyle) setCell(['battingprofile', 'battingstyle'], data.battingProfile || data.battingStyle);
  if (data.battingPosition) setCell(['battingposition', 'position'], data.battingPosition);
  if (data.bowlingProfile || data.bowlingStyle) setCell(['bowlingprofile', 'bowlingstyle'], data.bowlingProfile || data.bowlingStyle);
  if (data.wicketKeeper || data.isWicketKeeper) setCell(['areyouawicketkeeper?', 'areyouawicketkeeper', 'wicketkeeper', 'wk'], data.wicketKeeper || data.isWicketKeeper);
  if (data.photo || data.photoUrl) setCell(['photo', 'image', 'photourl'], data.photo || data.photoUrl);
  if (data.matches !== undefined) setCell(['matches'], data.matches);
  if (data.runs !== undefined) setCell(['runs'], data.runs);
  if (data.hundreds !== undefined || data["100's"] !== undefined) setCell(["100's", '100s', 'hundreds'], data.hundreds || data["100's"]);
  if (data.fifties !== undefined || data["50's"] !== undefined) setCell(["50's", '50s', 'fifties'], data.fifties || data["50's"]);
  if (data.thirties !== undefined || data["30's"] !== undefined) setCell(["30's", '30s', 'thirties'], data.thirties || data["30's"]);
  if (data.sr !== undefined || data.strikeRate !== undefined) setCell(['sr', 'strikerate'], data.sr || data.strikeRate);
  if (data.avg !== undefined || data.average !== undefined) setCell(['avg', 'average'], data.avg || data.average);
  if (data.wickets !== undefined) setCell(['wickets'], data.wickets);
  if (data.fiveWickets !== undefined || data['5 Wkts'] !== undefined) setCell(['5wkts', '5wickets'], data.fiveWickets || data['5 Wkts']);
  if (data.threeWickets !== undefined || data['3 Wkts'] !== undefined) setCell(['3wkts', '3wickets'], data.threeWickets || data['3 Wkts']);
  if (data.economy !== undefined) setCell(['economy', 'econ'], data.economy);

  for (const [label, ...aliases] of careerFields) {
    if (data[label] !== undefined) setCell([label, ...aliases].map(careerKey), data[label]);
  }
  return { success: true, message: 'Player updated successfully', player: data };
}

function deletePlayer(playerName, eventCode, bookingId) {
  const name = String(playerName || '').trim().toLowerCase();
  const event = String(eventCode || '').trim().toUpperCase();
  const id = String(bookingId ?? '').trim();
  if (!name || !event) return { error: 'Player name and tournament are required.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
    const [headers, ...rows] = sheet.getDataRange().getValues();
    const keys = headers.map(careerKey);
    const nameCol = keys.findIndex(k => ['name','playername','fullname','player'].includes(k));
    const eventCol = keys.findIndex(k => k === 'eventcode' || k === 'event');
    const idCol = keys.includes('bookingid') ? keys.indexOf('bookingid') : keys.indexOf('id');
    if (nameCol < 0 || (id && idCol < 0)) return { error: 'Missing player name or booking ID column.' };

    const matches = [];
    rows.forEach((row, index) => {
      const rowEvent = String(row[eventCol] || '').trim().toUpperCase() || 'ESL2026';
      if (rowEvent !== event || String(row[nameCol] || '').trim().toLowerCase() !== name) return;
      if (id && String(row[idCol] ?? '').trim() !== id) return;
      matches.push(index + 2);
    });
    if (matches.length !== 1) return { error: 'No unique registration matched in Google Sheets. Refresh the player list.' };
    sheet.deleteRow(matches[0]);
    SpreadsheetApp.flush();
    return { success: true, message: 'Player deleted from Google Sheets' };
  } finally {
    lock.releaseLock();
  }
}

// ===================== AUTH =====================

function authenticate(username, password, eventCode) {
  const teams = getTeams(eventCode).teams;
  const u = (username || '').trim();
  const p = (password || '').trim();

  for (const t of teams) {
    if (t.username === u && t.password === p) {
      return {
        success: true,
        team: {
          eventCode: t.eventCode,
          teamName: t.teamName,
          logoUrl: t.logoUrl,
          ownerName: t.ownerName,
          iconPlayer: t.iconPlayer,
          purseRemaining: t.purseRemaining,
          maxPlayers: t.maxPlayers
        }
      };
    }
  }
  return { success: false, error: 'Invalid credentials' };
}

// ===================== DASHBOARD =====================

function getDashboard(teamName, eventCode) {
  const settings = getSettings(eventCode).settings;
  const log = getAuctionLog(eventCode).log;
  const teams = getTeams(eventCode).teams;

  const myPlayers = log.filter(l => l.team === teamName && l.status === 'Sold');
  const allSold = log.filter(l => l.status === 'Sold');
  const allUnsold = log.filter(l => l.status === 'Unsold');
  const myTeam = teams.find(t => t.teamName === teamName) || {};

  return {
    currentPlayer: settings.current_player_name || '',
    currentBid: settings.current_bid || '0',
    currentBidder: settings.current_bidder || '',
    auctionStatus: settings.auction_status || 'stopped',
    myPlayers,
    allSold,
    allUnsold,
    purseRemaining: myTeam.purseRemaining || 0,
    totalTeams: teams.length,
    teams: teams.map(t => ({
      teamName: t.teamName,
      logoUrl: t.logoUrl,
      ownerName: t.ownerName,
      iconPlayer: t.iconPlayer,
      playerCount: allSold.filter(s => s.team === t.teamName).length,
      purseRemaining: t.purseRemaining
    }))
  };
}

// ===================== RESET =====================

function resetAuction(eventCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const filterCode = (eventCode || '').trim().toUpperCase();

  // Clear auction log for this event
  const logSheet = ss.getSheetByName(AUCTION_LOG_SHEET);
  if (logSheet) {
    const data = logSheet.getDataRange().getValues();
    if (data.length > 1) {
      const rawHeaders = data[0].map(h => String(h || '').trim());
      let evColIdx = -1;
      for (let c = 0; c < rawHeaders.length; c++) {
        const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
        if (k === 'eventcode' || k === 'event') {
          evColIdx = c;
          break;
        }
      }
      for (let i = data.length - 1; i >= 1; i--) {
        const rowCode = evColIdx !== -1 ? String(data[i][evColIdx] || '').trim().toUpperCase() : '';
        if (!filterCode || !rowCode || rowCode === filterCode) {
          logSheet.deleteRow(i + 1);
        }
      }
    }
  }

  // Reset settings
  updateSettings({
    current_player_index: '',
    current_player_name: '',
    current_bid: '0',
    current_bidder: '',
    auction_status: 'stopped'
  }, eventCode);

  updateAllTeamPurses(eventCode);

  return { success: true };
}

// ===================== GOOGLE DRIVE FILE UPLOADS =====================

function uploadFile(data) {
  const baseFolderId = (data.baseFolderId || DRIVE_BASE_FOLDER_ID || '').trim();
  if (!baseFolderId) {
    return { error: 'No base Google Drive folder ID configured' };
  }

  let baseFolder;
  try {
    baseFolder = DriveApp.getFolderById(baseFolderId);
  } catch (err) {
    return { error: 'Could not access base Drive folder. Please verify permissions or folder ID: ' + err.message };
  }

  const type = (data.type || '').trim().toLowerCase(); // 'banner' or 'teamlogo'
  const eventCode = (data.eventCode || 'ESL2026').trim().toUpperCase();
  const teamName = (data.teamName || '').trim();
  const rawBase64 = data.base64Data || '';
  const mimeType = (data.mimeType || 'image/png').toLowerCase();

  if (!rawBase64) {
    return { error: 'No image content provided for upload' };
  }

  // Strip data:image/...;base64, prefix if present
  let cleanBase64 = rawBase64;
  if (cleanBase64.indexOf(',') !== -1) {
    cleanBase64 = cleanBase64.split(',')[1];
  }

  const bytes = Utilities.base64Decode(cleanBase64);

  // 1. Get or create EventCode subfolder inside Base Folder
  const eventFolder = getOrCreateSubFolder(baseFolder, eventCode);

  let targetFolder = eventFolder;
  let targetFileName = '';

  if (type === 'banner' || type === 'eventbanner') {
    // Banner should be uploaded under folder named as EventCode. File name should be banner.jpg | png
    const ext = (mimeType.includes('jpeg') || mimeType.includes('jpg')) ? 'jpg' : (mimeType.includes('webp') ? 'webp' : 'png');
    targetFileName = 'banner.' + ext;

    // Trash previous banner files in this event folder
    trashFilesByNamePattern(eventFolder, /^banner\.(png|jpe?g|webp)$/i);
    targetFolder = eventFolder;
  } else if (type === 'teamlogo' || type === 'logo') {
    // Team logo should be uploaded under folder named as EventCode/Teams and File name should be <teamname>.jpg | png
    if (!teamName) {
      return { error: 'Team name is required for team logo upload' };
    }
    const teamsFolder = getOrCreateSubFolder(eventFolder, 'Teams');
    const ext = (mimeType.includes('jpeg') || mimeType.includes('jpg')) ? 'jpg' : (mimeType.includes('webp') ? 'webp' : 'png');
    const safeName = teamName.replace(/[/\\?%*:|"<>]/g, '_').trim();
    targetFileName = safeName + '.' + ext;

    // Trash previous logos for this team
    trashFilesByName(teamsFolder, safeName + '.png');
    trashFilesByName(teamsFolder, safeName + '.jpg');
    trashFilesByName(teamsFolder, safeName + '.jpeg');
    trashFilesByName(teamsFolder, safeName + '.webp');
    targetFolder = teamsFolder;
  } else if (type === 'playerphoto' || type === 'player' || type === 'photo') {
    // Player photo should be uploaded under folder named as EventCode/players and File name should be <playerName>.jpg | png
    const playerName = (data.playerName || '').trim();
    if (!playerName) {
      return { error: 'Player name is required for player photo upload' };
    }
    const playersFolder = getOrCreateSubFolder(eventFolder, 'players');
    const ext = (mimeType.includes('jpeg') || mimeType.includes('jpg')) ? 'jpg' : (mimeType.includes('webp') ? 'webp' : 'png');
    const safeName = playerName.replace(/[/\\?%*:|"<>]/g, '_').trim();
    targetFileName = safeName + '.' + ext;

    // Trash previous photos for this player
    trashFilesByName(playersFolder, safeName + '.png');
    trashFilesByName(playersFolder, safeName + '.jpg');
    trashFilesByName(playersFolder, safeName + '.jpeg');
    trashFilesByName(playersFolder, safeName + '.webp');
    targetFolder = playersFolder;
  } else {
    return { error: 'Unknown upload type: ' + type + '. Must be "banner", "teamLogo", or "playerPhoto"' };
  }

  const blob = Utilities.newBlob(bytes, mimeType, targetFileName);
  const file = targetFolder.createFile(blob);

  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Set sharing warning:', e);
  }

  const fileId = file.getId();
  const driveViewUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
  const publicUrl = driveViewUrl;
  const folderPath = type.includes('banner') ? eventCode : (type.includes('player') || type.includes('photo') ? (eventCode + '/players') : (eventCode + '/Teams'));

  // Automatically update Sheet row if event, team, or player already exists
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (type.includes('banner')) {
      const eSheet = ss.getSheetByName(EVENTS_SHEET);
      if (eSheet) {
        const eData = eSheet.getDataRange().getValues();
        for (let i = 1; i < eData.length; i++) {
          if (String(eData[i][1] || '').trim().toUpperCase() === eventCode) {
            eSheet.getRange(i + 1, 8).setValue(publicUrl);
            break;
          }
        }
      }
    } else if (type.includes('logo')) {
      const tSheet = ss.getSheetByName(TEAMS_SHEET);
      if (tSheet) {
        const tRows = tSheet.getDataRange().getValues();
        const rawHeaders = tRows[0].map(h => String(h || '').trim());
        const colMap = {};
        for (let c = 0; c < rawHeaders.length; c++) {
          const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
          if (k) colMap[k] = c;
        }
        const teamColIdx = colMap['teamname'] !== undefined ? colMap['teamname'] : (colMap['team'] !== undefined ? colMap['team'] : 0);
        const evColIdx = colMap['eventcode'] !== undefined ? colMap['eventcode'] : (colMap['event'] !== undefined ? colMap['event'] : -1);
        const logoColIdx = colMap['logourl'] !== undefined ? colMap['logourl'] : (colMap['logo'] !== undefined ? colMap['logo'] : 1);

        for (let i = 1; i < tRows.length; i++) {
          const tName = String(tRows[i][teamColIdx] || '').trim().toLowerCase();
          const rowCode = evColIdx !== -1 ? (String(tRows[i][evColIdx] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';
          if (tName === teamName.toLowerCase() && rowCode === eventCode) {
            tSheet.getRange(i + 1, logoColIdx + 1).setValue(publicUrl);
            break;
          }
        }
      }
    } else if (type.includes('player') || type.includes('photo')) {
      const pSheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
      if (pSheet) {
        const pRows = pSheet.getDataRange().getValues();
        const rawHeaders = pRows[0].map(h => String(h || '').trim());
        let nameColIdx = -1;
        let evColIdx = -1;
        let photoColIdx = -1;
        for (let c = 0; c < rawHeaders.length; c++) {
          const k = rawHeaders[c].toLowerCase().replace(/[\s_-]/g, '');
          if (k === 'name' || k === 'playername' || k === 'player') nameColIdx = c;
          if (k === 'eventcode' || k === 'event') evColIdx = c;
          if (k === 'photo' || k === 'image' || k === 'photourl') photoColIdx = c;
        }
        if (photoColIdx === -1) {
          photoColIdx = rawHeaders.length;
          pSheet.getRange(1, photoColIdx + 1).setValue('Photo');
        }
        if (nameColIdx !== -1) {
          const targetPlayerName = (data.playerName || '').trim().toLowerCase();
          for (let i = 1; i < pRows.length; i++) {
            const pName = String(pRows[i][nameColIdx] || '').trim().toLowerCase();
            const rowCode = evColIdx !== -1 ? (String(pRows[i][evColIdx] || '').trim().toUpperCase() || 'ESL2026') : 'ESL2026';
            if (pName === targetPlayerName && (rowCode === eventCode || eventCode === 'ALL')) {
              pSheet.getRange(i + 1, photoColIdx + 1).setValue(publicUrl);
              break;
            }
          }
        }
      }
    }
  } catch (sheetErr) {
    console.warn('Auto-sheet update warning:', sheetErr);
  }

  return {
    success: true,
    fileId: fileId,
    fileName: targetFileName,
    folderPath: folderPath,
    url: publicUrl,
    viewUrl: driveViewUrl
  };
}

// Keep pending assignments in Script Properties. Only completed rounds go to the display.
function manageFixture_(data) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('FIXTURE_ADMIN_CODE') || getSettings().settings.access_code;
  if (!secret || secret !== data.adminCode) return { authRequired: true, error: 'Invalid fixture admin code.' };
  const code = String(data.eventCode || '').trim().toUpperCase();
  const event = getEvents().events.find(e => e.eventCode === code);
  if (!code || !event) throw new Error('Tournament not found.');
  const key = 'fixture:' + code;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const saved = props.getProperty(key);
    let state = saved ? JSON.parse(Utilities.ungzip(Utilities.newBlob(
      Utilities.base64Decode(saved), 'application/x-gzip')).getDataAsString()) : null;
    const names = new Map();
    for (const team of getTeams('').teams) {
      if ([code, 'ALL'].includes(team.eventCode)) names.set(team.teamName.toLowerCase(), team.teamName);
    }
    const teams = Array.from(names.values()).sort((a,b) => a.localeCompare(b));
    if (!state) state = { revision: 0, matches: [], draws: [], teams, slots: teams.map((_, i) =>
      ({ label: 'Team ' + (i + 1), reserved: '' })) };
    if (data.action !== 'loadFixture') {
      if (data.revision !== state.revision) throw new Error('Another admin updated this fixture. Reload before continuing.');
      state = updateFixture_(state, data, teams);
      state.revision++;
      const packed = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(state))).getBytes());
      if (packed.length > 9000) throw new Error('Fixture exceeds the available storage. Shorten match or venue details.');
      props.setProperty(key, packed);
    }
    return { state, teams, eventName: event.eventName };
  } finally {
    lock.releaseLock();
  }
}

function updateFixture_(state, data, teams) {
  const text = value => String(value || '').trim();
  if (data.action === 'resetFixture') return { ...state, draws: [] };
  if (data.action === 'saveFixture') {
    if (state.draws.length) throw new Error('Reset the draw before editing the fixture.');
    const slots = data.slots.map(s => ({ label: text(s.label), reserved: text(s.reserved) }));
    if (slots.length < 2 || slots.length > teams.length) throw new Error('Use at least two slots and no more than the registered teams.');
    if (slots.some(s => !s.label) || new Set(slots.map(s => s.label.toLowerCase())).size !== slots.length)
      throw new Error('Give each placeholder a unique name.');
    const reserved = slots.map(s => s.reserved).filter(Boolean);
    if (reserved.some(name => !teams.includes(name)) || new Set(reserved).size !== reserved.length)
      throw new Error('Each reserved team must be registered and assigned only once.');
    const matches = data.matches.map(m => ({
      number: text(m.number), date: text(m.date), time: text(m.time), venue: text(m.venue), a: m.a, b: m.b
    }));
    const valid = i => Number.isInteger(i) && i >= 0 && i < slots.length;
    if (!matches.length || matches.some(m => !m.number || !m.time || !m.venue || !valid(m.a) || !valid(m.b) || m.a === m.b))
      throw new Error('Enter a match number, time, venue and two different placeholders for every match.');
    if (new Set(matches.map(m => m.number.toLowerCase())).size !== matches.length)
      throw new Error('Match numbers must be unique.');
    return { ...state, slots, matches, teams };
  }
  const slot = data.slot;
  if (data.action !== 'drawFixture' || !state.matches.length || !Number.isInteger(slot) ||
      !state.slots[slot] || state.draws.some(d => d.slot === slot))
    throw new Error('Select an undrawn placeholder from a saved fixture.');
  const reserved = state.slots[slot].reserved;
  const blocked = new Set([...state.slots.map(s => s.reserved), ...state.draws.map(d => d.team)]);
  const pool = state.teams.filter(name => !blocked.has(name));
  const team = reserved || pool[Math.floor(Math.random() * pool.length)];
  if (!team) throw new Error('No eligible teams remain.');
  const draws = [...state.draws, { slot, team, preset: !!reserved }];
  if (state.slots.length === draws.length + 1 && state.teams.length === draws.length + 1) {
    const last = state.slots.findIndex((_, i) => !draws.some(d => d.slot === i));
    const remaining = state.teams.find(name => !draws.some(d => d.team === name));
    const preset = state.slots[last].reserved;
    if (!remaining || (preset && preset !== remaining)) throw new Error('Check the last team assignment.');
    draws.push({ slot: last, team: remaining, preset: !!preset, automatic: true });
  }
  return { ...state, draws };
}

function manageSponsors(data) {
  const settings = getSettings().settings;
  const secret = PropertiesService.getScriptProperties().getProperty('SPONSOR_ADMIN_CODE') || settings.access_code;
  if (!secret || data.adminCode !== secret) return { error: 'Invalid sponsor admin code.', authRequired: true };
  return sponsorFiles_(data, settings);
}

function sponsorFiles_(data, settings) {
  const eventCode = String(data.eventCode || '').trim().toUpperCase();
  const event = getEvents().events.find(item => item.eventCode === eventCode);
  if (!event || !eventCode) throw new Error('Event not found.');

  const adding = data.action === 'addSponsor';
  const editing = data.action === 'editSponsor';
  const deleting = data.action === 'deleteSponsor';
  const writing = adding || editing || deleting;
  const code = String(data.code || '').trim();
  const title = String(data.title || '').trim().replace(/[\r\n]+/g, ' ');
  const description = String(data.description || '').trim();
  const metadata = ('CricBid Sponsor: ' + title + '\n' + description).trimEnd();
  let blob;
  if (adding || editing) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(code) || title.length > 120)
      throw new Error('Enter a valid sponsor code and limit the optional title to 120 characters.');
  }
  if (adding || (editing && data.base64)) {
    if (!data.base64 || data.base64.length > 6990508) throw new Error('Choose a logo up to 5 MB.');
    const bytes = Utilities.base64Decode(data.base64);
    const startsWith = signature => signature.every((b, i) => (bytes[i] & 255) === b);
    const png = startsWith([137,80,78,71,13,10,26,10]);
    if (bytes.length > 5242880 || (!png && !startsWith([255,216,255])))
      throw new Error('Choose a JPG or PNG up to 5 MB.');
    blob = Utilities.newBlob(bytes, png ? 'image/png' : 'image/jpeg', code + (png ? '.png' : '.jpg'));
  }

  function subfolder(parent, name) {
    if (!parent) return null;
    if (adding) return getOrCreateSubFolder(parent, name);
    const matches = parent.getFoldersByName(name);
    return matches.hasNext() ? matches.next() : null;
  }

  const lock = LockService.getScriptLock();
  if (writing) lock.waitLock(30000);
  try {
    const root = DriveApp.getFolderById(settings.drive_base_folder_id || DRIVE_BASE_FOLDER_ID);
    const folder = subfolder(subfolder(root, eventCode), 'sponsors');
    const files = folder && folder.getFiles();
    const sponsors = [];
    let target;
    let duplicate = false;
    while (files && files.hasNext()) {
      const file = files.next();
      const match = /^([A-Za-z0-9_-]+)\.(jpg|png)$/i.exec(file.getName());
      if (!match) continue;
      const fileId = file.getId();
      const isTarget = fileId === data.fileId && match[1] === (editing ? data.originalCode : code);
      if ((adding || (editing && !isTarget)) && match[1].toLowerCase() === code.toLowerCase())
        duplicate = true;
      const [header, ...lines] = (file.getDescription() || '').split(/\r?\n/);
      if (header !== 'CricBid Sponsor:' && !header.startsWith('CricBid Sponsor: ')) continue;
      if (data.action === 'getSponsorLogo' && fileId === data.fileId && match[1] === code) {
        const image = file.getThumbnail() || file.getBlob();
        const mime = image.getContentType();
        if (!['image/jpeg', 'image/png'].includes(mime)) throw new Error('Unsupported logo format.');
        return { imageUrl: 'data:' + mime + ';base64,' + Utilities.base64Encode(image.getBytes()) };
      }
      if ((editing || deleting) && isTarget) target = file;
      else sponsors.push({ code: match[1], title: header.slice('CricBid Sponsor: '.length), description: lines.join('\n'), fileId });
    }
    if (data.action === 'getSponsorLogo') throw new Error('Sponsor logo not found.');
    if ((editing || deleting) && !target) throw new Error('Sponsor not found. Refresh the page and try again.');
    if (duplicate) throw new Error('This sponsor code already exists for this event.');
    if (deleting) target.setTrashed(true);
    if (editing && !blob) {
      const oldName = target.getName();
      const rename = code !== data.originalCode;
      if (rename) target.setName(code + oldName.slice(oldName.lastIndexOf('.')));
      try {
        target.setDescription(metadata);
      } catch (err) {
        if (rename) target.setName(oldName);
        throw err;
      }
      sponsors.push({ code, title, description, fileId: data.fileId });
    }
    if (blob) {
      const file = folder.createFile(blob);
      try {
        file.setDescription(metadata);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        sponsors.push({ code, title, description, fileId: file.getId() });
        if (editing) target.setTrashed(true);
      } catch (err) {
        file.setTrashed(true);
        throw err;
      }
    }
    return { eventName: event.eventName, sponsors: sponsors.sort((a,b) => a.code.localeCompare(b.code)) };
  } finally {
    if (writing) lock.releaseLock();
  }
}

function getOrCreateSubFolder(parentFolder, folderName) {
  const folders = parentFolder.getFoldersByName(folderName);
  while (folders.hasNext()) {
    const f = folders.next();
    if (!f.isTrashed()) return f;
  }
  return parentFolder.createFolder(folderName);
}

function trashFilesByName(folder, fileName) {
  const files = folder.getFilesByName(fileName);
  while (files.hasNext()) {
    const f = files.next();
    f.setTrashed(true);
  }
}

function trashFilesByNamePattern(folder, regex) {
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (regex.test(f.getName())) {
      f.setTrashed(true);
    }
  }
}

const careerFields = [
  ['Matches'], ['Runs'], ["100's", '100s', 'hundreds'], ["50's", '50s', 'fifties'],
  ["30's", '30s', 'thirties'], ['SR', 'Strike Rate'], ['Avg', 'Batting Avg', 'Average'],
  ['Wickets'], ['5 Wkts', '5 Wickets'], ['3 Wkts', '3 Wickets'], ['Economy', 'Econ'],
  ['Catches'], ['Runouts', 'Run Outs'], ['Stumpings']
];
function careerKey(key) { return String(key).toLowerCase().replace(/[\s_-]/g, ''); }
const cricLinkHeaders = ['CricHeroes Profile Link','CricHeroes URL','CricHeroes Profile','CricHeroes Link','CricHeroes Profile URL','CricHeroes','CricHeros Profile Link'];

function pendingSheetJob() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
  const [headers, ...rows] = sheet.getDataRange().getDisplayValues();
  const keys = headers.map(careerKey);
  const column = (...names) => keys.findIndex(key => names.includes(key));
  const linkCol = cricLinkHeaders.map(h => keys.indexOf(careerKey(h))).find(i => i >= 0);
  const statusCol = column('cricheroessyncstatus');
  const eventCol = column('eventcode','event');
  const bookingCol = keys.includes('bookingid') ? keys.indexOf('bookingid') : column('id');
  const nameCol = column('name','playername','player');
  const counts = new Map();
  const candidates = [];
  for (const row of rows) {
    const event = (row[eventCol] || 'ESL2026').trim().toUpperCase();
    const bookingId = (row[bookingCol] || '').trim();
    const key = 'cricJob:' + JSON.stringify([event,bookingId]);
    counts.set(key,(counts.get(key) || 0) + 1);
    const link = row[linkCol] || '';
    const status = (row[statusCol] || '').trim().toLowerCase();
    if (status === 'pending' || (!status && link.trim())) {
      candidates.push({key,job:{event,bookingId,name:row[nameCol],link}});
    }
  }
  return {candidates,counts};
}

function statsWorker(data) {
  const store = PropertiesService.getScriptProperties();
  const secret = store.getProperty('CRIC_WORKER_KEY');
  if (!secret || secret !== data.secret) throw Error('Invalid worker key.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (data.action === 'completeCricStats' || data.action === 'failCricStats') {
      if (!String(data.key).startsWith('cricJob:')) throw Error('Invalid job.');
      const job = JSON.parse(store.getProperty(data.key) || 'null');
      if (!job || !job.lease || job.lease !== data.lease) throw Error('Job expired.');
      const failed = data.action === 'failCricStats';
      const result = playerCareerRequest({eventCode:job.event,stats:data.stats,failed},job);
      SpreadsheetApp.flush();
      if (failed && !result.discarded) {
        // Keep the retry delay, but invalidate the failed attempt.
        delete job.lease;
        store.setProperty(data.key, JSON.stringify(job));
      } else {
        store.deleteProperty(data.key);
      }
      return result;
    }
    function claim(key,job) {
      job.until = Date.now() + 300000;
      job.lease = Utilities.getUuid();
      store.setProperty(key, JSON.stringify(job));
      return {job:{key,lease:job.lease,link:job.link}};
    }
    const queued = store.getProperties();
    let waiting = 0;
    for (const [key,raw] of Object.entries(queued)) {
      if (!key.startsWith('cricJob:')) continue;
      const job = JSON.parse(raw);
      if (job.until > Date.now()) {
        waiting++;
        continue;
      }
      return claim(key,job);
    }
    // Imports and direct sheet edits can leave pending rows without a queue entry.
    const {candidates,counts} = pendingSheetJob();
    let blocked = 0;
    for (const {key,job} of candidates) {
      if (queued[key]) continue;
      if (!job.bookingId || job.bookingId.length > 150 || !job.name?.trim() ||
          !/^[A-Z0-9_-]+$/.test(job.event) || counts.get(key) !== 1 ||
          !/^https:\/\/(?:(?:www\.)?cricheroes\.com\/player-profile\/\d+|chshare\.link\/player\/[\w-]+)/i.test(job.link.trim())) {
        blocked++;
        continue;
      }
      return claim(key,job);
    }
    return {job:null,waiting,blocked};
  } finally { lock.releaseLock(); }
}

function playerCareerRequest(data, job) {
  const event = String(data.eventCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(event)) throw Error('Invalid event.');
  const cache = CacheService.getScriptCache();
  const contactMode = ['lookupPlayerContact','savePlayerContact'].includes(data.action);
  const prefix = contactMode ? 'contact:' : 'career:';
  const saving = !!job || data.action === 'saveCareerStats' || data.action === 'savePlayerContact';
  const contactColumns = {
    link: cricLinkHeaders,
    club: ['Club','Club Name','Cricket Club'],
    phone: ['Mobile Number','Mobile','Phone','Phone Number','Contact Number']
  };
  const session = job || saving && JSON.parse(cache.get(prefix + String(data.session).slice(0,80)) || 'null');
  if (saving && (!session || session.event !== event)) throw Error('Session expired. Enter your booking ID again.');
  const bookingId = String((saving ? session.bookingId : data.bookingId) || '').trim();
  if (!bookingId || bookingId.length > 150) throw Error('Enter a valid booking ID.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
  const lock = LockService.getScriptLock();
  if (saving && !job) lock.waitLock(10000);
  try {
    const [headers, ...rows] = sheet.getDataRange().getDisplayValues();
    const keys = headers.map(careerKey);
    const col = (...aliases) => keys.findIndex(key => aliases.map(careerKey).includes(key));
    const contactIndex = key => contactColumns[key].map(alias => keys.indexOf(careerKey(alias))).find(i => i >= 0);
    const bookingIndex = keys.includes('bookingid') ? keys.indexOf('bookingid') : col('id');
    const profiles = [];
    const tournament = saving ? null : getEvents().events.find(item => item.eventCode === event);
    rows.forEach((row, index) => {
      if ((String(row[col('eventcode','event')] || 'ESL2026').trim().toUpperCase()) !== event ||
          String(row[bookingIndex] || '').trim() !== bookingId) return;
      const name = row[col('name','playername','player')];
      const booking = row[bookingIndex] || '';
      const stats = {};
      careerFields.forEach(([label,...aliases]) => { stats[label] = row[col(label,...aliases)] || ''; });
      const profile = {id: JSON.stringify([index+2,name,booking]), name, booking, stats, row: index+2};
      if (!saving) {
        const read = (...aliases) => aliases.map(alias => row[keys.indexOf(careerKey(alias))]).find(v => v && v.trim()) || '';
        if (contactMode) {
          profile.contact = {
            link: row[contactIndex('link')] || '',
            club: row[contactIndex('club')] || ''
          };
        }
        const batting = playerHand(read('Batting Profile','Batting Style'));
        const position = read('Batting position','Batting Order','Position');
        const bowling = playerHand(read('Bowling Profile','Bowling Style'));
        const dobCol = col('Date of Birth','DOB','Birth Date');
        const dob = dobCol < 0 ? '' : formatDate(sheet.getRange(index+2,dobCol+1).getValue());
        profile.details = {
          auctionPlayer: read('Auction Player') || 'Active',
          ...(contactMode ? {
            phone: row[contactIndex('phone')] || '',
            keeper: /^(yes|y|true|1)$/i.test(read('Are you a wicket keeper?', 'Are you a wicket keeper', 'Wicket keeper','WK').trim()) ? 'Yes' : 'No'
          } : {}),
          photo: read('Photo','Photo URL','Player Photo','Profile Photo','Image','Picture','Avatar','Drive View URL'),
          club: read('Club','Club Name','Cricket Club'),
          age: playerAge(dob,tournament) || read('Age'),
          batting, position, bowling,
          role: cricketRole(position,batting,bowling) || read('Cricketing Profile','Role','Player Role')
        };
      }
      profiles.push(profile);
    });
    if (!saving) {
      if (!profiles.length) throw Error('No registration matches this booking ID for this event.');
      const token = Utilities.getUuid() + Utilities.getUuid();
      cache.put(prefix + token,JSON.stringify({event,bookingId,ids:profiles.map(p=>p.id)}),900);
      return {session:token,profiles:profiles.map(({row,...profile})=>profile)};
    }
    const profile = job ? profiles.find(p => p.name === job.name) :
      profiles.find(p => p.id === data.profileId && session.ids.includes(p.id));
    if (job && (!profile || profiles.length !== 1 || rows[profile.row-2][contactIndex('link')] !== job.link)) {
      return {discarded:true};
    }
    if (!profile) throw Error('Registration changed. Enter your booking ID again.');
    function setSyncStatus(status) {
      const header = 'CricHeroes Sync Status';
      let index = col(header);
      if (index < 0) {
        index = sheet.getLastColumn();
        if (index >= sheet.getMaxColumns()) sheet.insertColumnAfter(index);
        sheet.getRange(1,index+1).setValue(header);
        keys[index] = careerKey(header);
      }
      sheet.getRange(profile.row,index+1).setValue(status);
    }
    if (job && data.failed) {
      setSyncStatus('error');
      return {success:true};
    }
    if (contactMode) {
      if (typeof data.changes?.link === 'string') data.changes.link = data.changes.link.trim().replace(/[.,]+$/, '');
      const changes = Object.entries(data.changes || {});
      if (!changes.length) throw Error('Choose a profile field to update.');
      for (const [key,value] of changes) {
        if (!['link','club'].includes(key) || typeof value !== 'string') throw Error('Invalid profile field.');
        if (key === 'link' && value && (value.length > 500 ||
            !/^https:\/\/(?:(?:www\.)?cricheroes\.com\/player-profile\/\d+(?:\/[\w.%@~-]+){0,2}|chshare\.link\/player\/[\w-]+)\/?(?:[?#][^\s]*)?$/i.test(value))) {
          throw Error('Enter a CricHeroes player profile or player share link.');
        }
        if (key === 'club' && (value.length > 100 || /^\s*=|[\r\n]/.test(value))) throw Error('Invalid club name.');
      }
      if (profiles.length !== 1) throw Error('Duplicate booking ID. Contact the organiser.');
      const queued = Boolean(data.changes.link);
      if ('link' in data.changes) {
        const store = PropertiesService.getScriptProperties();
        const key = 'cricJob:' + JSON.stringify([event,bookingId]);
        if (queued) store.setProperty(key,JSON.stringify({event,bookingId,name:profile.name,link:data.changes.link}));
        else store.deleteProperty(key);
      }
      for (const [key,value] of changes) {
        let index = contactIndex(key);
        if (index === undefined) {
          index = sheet.getLastColumn();
          const header = contactColumns[key][0];
          sheet.getRange(1,index+1).setValue(header);
          keys[index] = careerKey(header);
        }
        sheet.getRange(profile.row,index+1).setNumberFormat('@').setValue(value);
      }
      if ('link' in data.changes) setSyncStatus(queued ? 'pending' : '');
      SpreadsheetApp.flush();
      return {success:true,queued};
    }
    const fields = Object.entries(data.stats || {});
    if (!fields.length || (job && fields.some(([,value]) => value === ''))) throw Error('Missing statistics.');
    for (const [key,value] of fields) {
      const decimal = ['SR','Avg','Economy'].includes(key);
      if (!careerFields.some(([label])=>label===key) || typeof value !== 'string' ||
          value.length > 15 || (value !== '' && !(decimal ? /^\d+(\.\d+)?$/ : /^\d+$/).test(value))) throw Error('Invalid career statistic.');
    }
    for (const [key,value] of fields) {
      const aliases = careerFields.find(([label]) => label === key);
      let index = col(...aliases);
      if (index < 0) {
        index = sheet.getLastColumn();
        sheet.getRange(1,index+1).setValue(key);
        keys.push(careerKey(key));
      }
      sheet.getRange(profile.row,index+1).setValue(value === '' ? '' : Number(value));
    }
    if (job) {
      SpreadsheetApp.flush();
      setSyncStatus('synced');
    }
    return {success:true};
  } finally { if (saving && !job) lock.releaseLock(); }
}

function readImportFile(filename, encoded) {
  const ext = String(filename).split('.').pop().toLowerCase();
  const types = {xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls:'application/vnd.ms-excel', csv:'text/csv'};
  if (!Object.hasOwnProperty.call(types, ext)) throw Error('Choose an XLSX, XLS or CSV file.');
  if (typeof encoded !== 'string' || !encoded || encoded.length > 11184812) throw Error('File is empty or exceeds 8 MB.');
  const blob = Utilities.newBlob(Utilities.base64Decode(encoded), types[ext], filename);
  if (ext === 'csv') return Utilities.parseCsv(blob.getDataAsString('UTF-8').replace(/^\uFEFF/, ''));
  const temp = Drive.Files.create({name:'Player import', mimeType:'application/vnd.google-apps.spreadsheet'}, blob, {fields:'id'});
  try {
    const range = SpreadsheetApp.openById(temp.id).getSheets()[0].getDataRange();
    const rows = range.getDisplayValues();
    const dob = rows[0].findIndex(h => /^(dob|dateofbirth|birthdate)$/i.test(h.replace(/[\s_-]/g,'')));
    if (dob >= 0) range.getValues().forEach((row,i) => {
      if (row[dob] instanceof Date) rows[i][dob] = Utilities.formatDate(row[dob],range.getSheet().getParent().getSpreadsheetTimeZone(),'yyyy-MM-dd');
    });
    return rows;
  } finally {
    DriveApp.getFileById(temp.id).setTrashed(true);
  }
}

function importPlayers(data) {
  const code = String(data.eventCode || '').trim().toUpperCase();
  const event = getEvents().events.find(e => e.eventCode === code);
  if (!event) throw Error('Choose an existing tournament.');
  const grid = readImportFile(data.filename, data.encoded);
  const aliases = [
    ['Name','Player Name','Player'], ['Event Code','Event'], ['Club','Club Name','Cricket Club'],
    ['Date of Birth','DOB','Birth Date'], ['Auction Player'], ['Player Category','Category'], ['Batting position','Batting Order','Position'],
    ['Booking ID','ID'], ['Mobile Number','Mobile','Phone'], ['Base Price','Base Value'],
    ['Cricketing Profile','Role','Player Role'], ['Batting Profile','Batting Style'],
    ['Bowling Profile','Bowling Style'], ['Are you a wicket keeper?','Wicket Keeper','WK'], ...careerFields
  ];
  const normalize = value => String(value || '').trim().toLowerCase().replace(/[\s_'?-]/g,'');
  const titles = new Map();
  aliases.forEach(group => group.forEach(alias => titles.set(normalize(alias),group[0])));
  const canonical = value => titles.get(normalize(value)) || String(value || '').trim();
  const input = (grid.shift() || []).map(canonical);
  const named = input.filter(Boolean);
  if (!input.includes('Booking ID')) throw Error('The first row must include Booking ID.');
  if (new Set(named.map(normalize)).size !== named.length) throw Error('The file contains duplicate column headings.');
  if (named.some(h => /[.#$\[\]\/\x00-\x1f]/.test(h) || h.startsWith('=') || ['__proto__','constructor','prototype'].includes(h))) throw Error('One or more column headings are unsupported.');
  const entries = [];
  grid.forEach((row,i) => {
    if (!row.some(v => String(v).trim())) return;
    const cells = row.map(v => String(v).trim());
    if (!cells[input.indexOf('Booking ID')]) throw Error('Missing booking ID on row ' + (i+2) + '.');
    const statusIndex = input.indexOf('Auction Player');
    if (statusIndex >= 0) {
      const status = (cells[statusIndex] || 'Active').toLowerCase();
      if (!['active','reserved'].includes(status)) throw Error('Invalid Auction Player on row ' + (i+2));
      cells[statusIndex] = status === 'reserved' ? 'Reserved' : 'Active';
    }
    entries.push(cells);
  });
  if (!entries.length) throw Error('No player rows found.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Attendee List') || ss.getSheetByName('AttendeeList') || ss.getSheetByName('Players') || ss.getSheets()[0];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const [headers,...existing] = sheet.getDataRange().getDisplayValues();
    const keys = headers.map(h => normalize(canonical(h)));
    const oldWidth = headers.length;
    for (const h of [...named,'Event Code','Name','Age','Cricketing Profile']) {
      if (!keys.includes(normalize(h))) { headers.push(h); keys.push(normalize(h)); }
    }
    const eventCol = keys.indexOf('eventcode'), nameCol = keys.indexOf('name');
    const idCol = keys.indexOf('bookingid');
    const known = new Map();
    existing.forEach((row,index) => {
      if (String(row[eventCol] || 'ESL2026').trim().toUpperCase() !== code) return;
      const id = String(row[idCol] || '').trim();
      if (id) known.set(id, known.has(id) ? null : {row, number:index+2, changes:new Map()});
    });
    const additions = [];
    const affected = new Map();
    const columns = input.map(h => h ? keys.indexOf(normalize(h)) : -1);
    for (const cells of entries) {
      const id = cells[input.indexOf('Booking ID')];
      if (known.get(id) === null) throw Error('Multiple registrations already use booking ID ' + id + ' in this event.');
      if (!known.has(id)) {
        const row = headers.map(() => '');
        row[eventCol] = code;
        additions.push(row);
        known.set(id,{row,number:null,changes:new Map()});
      }
      const record = known.get(id);
      columns.forEach((col,i) => {
        if (col < 0 || col === eventCol || !cells[i] || record.row[col] === cells[i]) return;
        record.row[col] = cells[i];
        record.changes.set(col,cells[i]);
      });
      const value = h => record.row[keys.indexOf(normalize(h))] || '';
      const set = (h,v) => {
        const col = keys.indexOf(normalize(h));
        if (col >= 0 && record.row[col] !== v) { record.row[col] = v; record.changes.set(col,v); }
      };
      for (const h of ['Batting Profile','Bowling Profile']) if (value(h)) set(h,playerHand(value(h)));
      const dob = value('Date of Birth');
      if (dob) {
        if (!playerDay(dob)) throw Error('Invalid date of birth for booking ' + id + '. Use YYYY-MM-DD or DD/MM/YYYY.');
        set('Date of Birth', playerDay(dob));
        set('Age',playerAge(dob,event));
      }
      const role = cricketRole(value('Batting position'),value('Batting Profile'),value('Bowling Profile'));
      if (role) set('Cricketing Profile',role);
      affected.set(id,record);
    }
    for (const [id,record] of affected) {
      if (!record.row[nameCol]) throw Error('A player name is required for booking ID ' + id + '.');
    }
    const literal = v => /^[=']/.test(v) ? "'" + v : v;
    if (headers.length > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(),headers.length-sheet.getMaxColumns());
    if (headers.length > oldWidth) sheet.getRange(1,oldWidth+1,1,headers.length-oldWidth).setValues([headers.slice(oldWidth)]);
    if (additions.length) {
      const last = sheet.getLastRow();
      if (last + additions.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(),last+additions.length-sheet.getMaxRows());
      sheet.getRange(last+1,1,additions.length,headers.length).setNumberFormat('@').setValues(additions.map(row=>row.map(literal)));
    }
    let updated = 0;
    for (const record of affected.values()) {
      if (!record.number || !record.changes.size) continue;
      for (const [col,value] of record.changes) {
        sheet.getRange(record.number,col+1).setNumberFormat('@').setValue(literal(value));
      }
      updated++;
    }
    SpreadsheetApp.flush();
    const players = [...affected.values()].map(({row}) => Object.fromEntries(headers.flatMap((h,i)=>h ? [[h,row[i] || '']] : [])));
    return {success:true,added:additions.length,updated,unchanged:affected.size-additions.length-updated,headers,players};
  } finally { lock.releaseLock(); }
}

function playerDay(value) {
    const text = String(value || '').trim();
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/.exec(text);
    const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
    if (!iso && !local) return '';
    const [year,month,day] = (iso ? iso.slice(1) : [local[3],local[2],local[1]]).map(Number);
    const date = new Date(Date.UTC(year,month-1,day));
    if (date.getUTCMonth() !== month-1 || date.getUTCDate() !== day) return '';
    return date.toISOString().slice(0,10);
}
function playerAge(dob, event) {
    const born = playerDay(dob);
    const cutoff = playerDay(event?.cutoffDate || event?.startDate);
    if (!born || !cutoff || born > cutoff) return '';
    return String(Number(cutoff.slice(0,4)) - Number(born.slice(0,4)) - Number(cutoff.slice(5) < born.slice(5)));
}
function playerHand(value) {
    return String(value || '').replace(/\bRH\b/gi,'Right Hand').replace(/\bLH\b/gi,'Left Hand');
}
function cricketRole(position, batting, bowling) {
    const order = String(position || batting || '').trim();
    const bowls = !/^(?:\s*|n\/?a|none|no|not applicable|does not bowl|none\s*\/\s*does not bowl|-)$/i.test(String(bowling || '').trim());
    if (/\b(?:top|middle)[\s-]*order\b/i.test(order)) return bowls ? 'All Rounder' : 'Batter';
    if (bowls && /\blower[\s-]*order\b/i.test(order)) return 'Bowler';
    return '';
}
