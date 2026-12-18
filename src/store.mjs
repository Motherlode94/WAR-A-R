// WAR A&R — artists, the demos they send and the decisions taken about them.
// Pure data functions: every change returns a new state, nothing here touches the page or storage.

export const SCHEMA = 'warlike.ar.v1';
export const STATUSES = [
  {id: 'spotted', label: 'Repéré'}, {id: 'contacted', label: 'Contacté'}, {id: 'demo', label: 'Démo reçue'}, {id: 'talks', label: 'En discussion'},
  {id: 'signed', label: 'Signé'}, {id: 'declined', label: 'Refusé'}, {id: 'paused', label: 'En veille'},
];
export const OPEN_STATUSES = ['spotted', 'contacted', 'demo', 'talks'];
export const CRITERIA = [{id: 'voice', label: 'Voix / interprétation'}, {id: 'production', label: 'Production'}, {id: 'originality', label: 'Originalité'}, {id: 'potential', label: 'Potentiel'}];
export const VERDICTS = [{id: 'follow', label: 'À suivre'}, {id: 'rework', label: 'À retravailler'}, {id: 'pass', label: 'Refus'}];
const LIMITS = {name: 80, text: 2000, short: 120, tags: 12, artists: 5000, demos: 20000, events: 50000};

const statusIds = new Set(STATUSES.map(s => s.id)), verdictIds = new Set(VERDICTS.map(v => v.id));
export const statusLabel = id => STATUSES.find(s => s.id === id)?.label ?? id;
const fail = message => { throw new Error(message); };
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isStamp = value => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const newId = () => globalThis.crypto.randomUUID();

// Only web links are kept: anything else (javascript:, data:…) is dropped, so a link is always safe to open.
export function webLink(value) {
  const candidate = text(value, 500);
  if (!candidate) return '';
  try { const url = new URL(candidate); return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''; } catch { return ''; }
}
const email = value => { const candidate = text(value, 200); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) ? candidate : ''; };
const tags = value => [...new Set((Array.isArray(value) ? value : String(value ?? '').split(',')).map(tag => text(tag, 30).toLowerCase()).filter(Boolean))].slice(0, LIMITS.tags);

export const createState = () => ({schema: SCHEMA, artists: [], demos: [], events: []});

function artistFields(input, previous = {}) {
  const name = text(input.name ?? previous.name, LIMITS.name);
  if (!name) fail('Le nom de l’artiste est requis');
  const next = input.nextActionOn ?? previous.nextActionOn ?? '';
  return {name, genre: text(input.genre ?? previous.genre, LIMITS.short), city: text(input.city ?? previous.city, LIMITS.short),
    email: 'email' in input ? email(input.email) : previous.email ?? '', link: 'link' in input ? webLink(input.link) : previous.link ?? '',
    source: text(input.source ?? previous.source, LIMITS.short), tags: 'tags' in input ? tags(input.tags) : previous.tags ?? [],
    notes: text(input.notes ?? previous.notes, LIMITS.text), nextActionOn: isDate(next) ? next : '', nextAction: text(input.nextAction ?? previous.nextAction, LIMITS.short)};
}
const event = (artistId, kind, detail, now, id) => ({id, artistId, kind, detail: text(detail, LIMITS.text), at: now});
const find = (list, id, label) => list.find(item => item.id === id) ?? fail(label + ' introuvable');

export function addArtist(state, input, now = new Date().toISOString(), id = newId) {
  if (state.artists.length >= LIMITS.artists) fail('Nombre maximal d’artistes atteint');
  const artist = {id: id(), status: 'spotted', createdAt: now, updatedAt: now, ...artistFields(input)};
  return {state: {...state, artists: [...state.artists, artist], events: [...state.events, event(artist.id, 'created', 'Fiche créée', now, id())]}, artist};
}

export function updateArtist(state, artistId, input, now = new Date().toISOString()) {
  const previous = find(state.artists, artistId, 'Artiste'), artist = {...previous, ...artistFields(input, previous), updatedAt: now};
  return {state: {...state, artists: state.artists.map(a => a.id === artistId ? artist : a)}, artist};
}

// A change of status is a decision: it is always recorded, with the reason given.
export function setStatus(state, artistId, status, reason = '', now = new Date().toISOString(), id = newId) {
  if (!statusIds.has(status)) fail('Statut inconnu');
  const previous = find(state.artists, artistId, 'Artiste');
  if (previous.status === status) return {state, artist: previous};
  const artist = {...previous, status, updatedAt: now}, detail = `${statusLabel(previous.status)} → ${statusLabel(status)}` + (text(reason, LIMITS.text) ? ' : ' + text(reason, LIMITS.text) : '');
  return {state: {...state, artists: state.artists.map(a => a.id === artistId ? artist : a), events: [...state.events, event(artistId, 'status', detail, now, id())]}, artist};
}

export function addNote(state, artistId, note, now = new Date().toISOString(), id = newId) {
  find(state.artists, artistId, 'Artiste');
  if (!text(note, LIMITS.text)) fail('Note vide');
  return {...state, events: [...state.events, event(artistId, 'note', note, now, id())]};
}

export function removeArtist(state, artistId) {
  find(state.artists, artistId, 'Artiste');
  return {...state, artists: state.artists.filter(a => a.id !== artistId), demos: state.demos.filter(d => d.artistId !== artistId), events: state.events.filter(e => e.artistId !== artistId)};
}

function scores(input = {}) {
  const out = {};
  for (const {id} of CRITERIA) { const value = Number(input[id]); if (input[id] !== '' && input[id] != null && Number.isFinite(value)) out[id] = Math.max(0, Math.min(5, Math.round(value * 2) / 2)); }
  return out;
}

export function addDemo(state, artistId, input, now = new Date().toISOString(), id = newId) {
  const artist = find(state.artists, artistId, 'Artiste'), title = text(input.title, LIMITS.name);
  if (!title) fail('Le titre de la démo est requis');
  if (state.demos.length >= LIMITS.demos) fail('Nombre maximal de démos atteint');
  const demo = {id: id(), artistId, title, link: webLink(input.link), receivedOn: isDate(input.receivedOn) ? input.receivedOn : now.slice(0, 10), listened: false, scores: {}, verdict: '', notes: text(input.notes, LIMITS.text), createdAt: now};
  let next = {...state, demos: [...state.demos, demo], events: [...state.events, event(artistId, 'demo', 'Démo reçue : ' + title, now, id())]};
  // Receiving a first demo moves a spotted or contacted artist forward, never backward.
  if (['spotted', 'contacted'].includes(artist.status)) next = setStatus(next, artistId, 'demo', 'première démo reçue', now, id).state;
  return {state: next, demo};
}

export function reviewDemo(state, demoId, input, now = new Date().toISOString(), id = newId) {
  const previous = find(state.demos, demoId, 'Démo'), verdict = input.verdict ?? previous.verdict;
  if (verdict && !verdictIds.has(verdict)) fail('Verdict inconnu');
  const demo = {...previous, listened: true, scores: scores(input.scores ?? previous.scores), verdict: verdict || '', notes: text(input.notes ?? previous.notes, LIMITS.text), reviewedAt: now};
  const score = demoScore(demo), label = VERDICTS.find(v => v.id === demo.verdict)?.label;
  const detail = `Écoute de « ${demo.title} »` + (score === null ? '' : ` : ${score.toFixed(1)}/5`) + (label ? ` — ${label}` : '');
  return {state: {...state, demos: state.demos.map(d => d.id === demoId ? demo : d), events: [...state.events, event(demo.artistId, 'review', detail, now, id())]}, demo};
}

export function removeDemo(state, demoId) {
  find(state.demos, demoId, 'Démo');
  return {...state, demos: state.demos.filter(d => d.id !== demoId)};
}

// Mean of the criteria that were actually scored; null when none was.
export function demoScore(demo) {
  const values = CRITERIA.map(c => demo.scores?.[c.id]).filter(Number.isFinite);
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

export function artistView(state, artist) {
  const demos = state.demos.filter(d => d.artistId === artist.id), rated = demos.map(demoScore).filter(v => v !== null);
  const activity = state.events.filter(e => e.artistId === artist.id).reduce((latest, e) => e.at > latest ? e.at : latest, artist.createdAt);
  return {...artist, demoCount: demos.length, unheard: demos.filter(d => !d.listened).length, bestScore: rated.length ? Math.max(...rated) : null, lastActivity: activity};
}

export function listArtists(state, {query = '', status = '', tag = '', sort = 'activity'} = {}) {
  const needle = query.trim().toLowerCase();
  const rows = state.artists.map(a => artistView(state, a)).filter(a => (!status || a.status === status) && (!tag || a.tags.includes(tag)) &&
    (!needle || [a.name, a.genre, a.city, a.source, a.notes, ...a.tags].some(field => field.toLowerCase().includes(needle))));
  const by = {name: (a, b) => a.name.localeCompare(b.name, 'fr'), score: (a, b) => (b.bestScore ?? -1) - (a.bestScore ?? -1) || a.name.localeCompare(b.name, 'fr'),
    activity: (a, b) => b.lastActivity.localeCompare(a.lastActivity) || a.name.localeCompare(b.name, 'fr'),
    next: (a, b) => (a.nextActionOn || '9999').localeCompare(b.nextActionOn || '9999') || a.name.localeCompare(b.name, 'fr')};
  return rows.sort(by[sort] ?? by.activity);
}

// What needs attention today: `today` is a YYYY-MM-DD date.
export function summary(state, today) {
  const byStatus = Object.fromEntries(STATUSES.map(s => [s.id, 0]));
  for (const artist of state.artists) byStatus[artist.status]++;
  const open = new Set(state.artists.filter(a => OPEN_STATUSES.includes(a.status)).map(a => a.id));
  return {artists: state.artists.length, byStatus, toListen: state.demos.filter(d => !d.listened && open.has(d.artistId)).length,
    due: state.artists.filter(a => open.has(a.id) && a.nextActionOn && a.nextActionOn <= today).sort((a, b) => a.nextActionOn.localeCompare(b.nextActionOn)).map(a => ({id: a.id, name: a.name, nextActionOn: a.nextActionOn, nextAction: a.nextAction}))};
}

export const history = (state, artistId) => state.events.filter(e => e.artistId === artistId).sort((a, b) => b.at.localeCompare(a.at));
export const allTags = state => [...new Set(state.artists.flatMap(a => a.tags))].sort((a, b) => a.localeCompare(b, 'fr'));

// Reads a saved or imported state. Anything malformed is refused or dropped; nothing is trusted as is.
export function normalise(raw) {
  if (!raw || typeof raw !== 'object' || raw.schema !== SCHEMA || !Array.isArray(raw.artists) || !Array.isArray(raw.demos) || !Array.isArray(raw.events)) fail('Données A&R non reconnues');
  const idOk = value => typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value), seen = new Set(), artists = [];
  for (const item of raw.artists.slice(0, LIMITS.artists)) {
    if (!item || typeof item !== 'object' || !idOk(item.id) || seen.has(item.id) || !text(item.name, LIMITS.name)) continue;
    seen.add(item.id);
    const created = isStamp(item.createdAt) ? item.createdAt : new Date(0).toISOString();
    artists.push({id: item.id, status: statusIds.has(item.status) ? item.status : 'spotted', createdAt: created, updatedAt: isStamp(item.updatedAt) ? item.updatedAt : created,
      ...artistFields({...item, email: item.email, link: item.link, tags: item.tags})});
  }
  const demoIds = new Set(), demos = [];
  for (const item of raw.demos.slice(0, LIMITS.demos)) {
    if (!item || typeof item !== 'object' || !idOk(item.id) || demoIds.has(item.id) || !seen.has(item.artistId) || !text(item.title, LIMITS.name)) continue;
    demoIds.add(item.id);
    const created = isStamp(item.createdAt) ? item.createdAt : new Date(0).toISOString();
    demos.push({id: item.id, artistId: item.artistId, title: text(item.title, LIMITS.name), link: webLink(item.link), receivedOn: isDate(item.receivedOn) ? item.receivedOn : created.slice(0, 10),
      listened: item.listened === true, scores: scores(item.scores && typeof item.scores === 'object' ? item.scores : {}), verdict: verdictIds.has(item.verdict) ? item.verdict : '',
      notes: text(item.notes, LIMITS.text), createdAt: created, ...(isStamp(item.reviewedAt) ? {reviewedAt: item.reviewedAt} : {})});
  }
  const eventIds = new Set(), events = [];
  for (const item of raw.events.slice(0, LIMITS.events)) {
    if (!item || typeof item !== 'object' || !idOk(item.id) || eventIds.has(item.id) || !seen.has(item.artistId) || !isStamp(item.at) || !['created', 'status', 'note', 'demo', 'review'].includes(item.kind)) continue;
    eventIds.add(item.id);
    events.push({id: item.id, artistId: item.artistId, kind: item.kind, detail: text(item.detail, LIMITS.text), at: item.at});
  }
  return {schema: SCHEMA, artists, demos, events};
}

// Adds what an imported file brings without touching what is already there (same id = already there).
export function merge(state, incoming) {
  const other = normalise(incoming), have = list => new Set(list.map(item => item.id));
  const artists = have(state.artists), demos = have(state.demos), events = have(state.events);
  const addedArtists = other.artists.filter(a => !artists.has(a.id));
  return {state: {schema: SCHEMA, artists: [...state.artists, ...addedArtists], demos: [...state.demos, ...other.demos.filter(d => !demos.has(d.id))], events: [...state.events, ...other.events.filter(e => !events.has(e.id))]},
    added: addedArtists.length, known: other.artists.length - addedArtists.length};
}

// Spreadsheet export. A cell starting with = + - or @ would be run as a formula by a spreadsheet: it is defused.
export function toCsv(state) {
  const cell = value => { let v = String(value ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",;\n\r]/.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v; };
  const head = ['Nom', 'Statut', 'Genre', 'Ville', 'E-mail', 'Lien', 'Source', 'Étiquettes', 'Démos', 'Meilleure note', 'Prochaine action', 'Échéance', 'Notes'];
  const rows = listArtists(state, {sort: 'name'}).map(a => [a.name, statusLabel(a.status), a.genre, a.city, a.email, a.link, a.source, a.tags.join(' '), a.demoCount, a.bestScore === null ? '' : a.bestScore.toFixed(1), a.nextAction, a.nextActionOn, a.notes]);
  return [head, ...rows].map(row => row.map(cell).join(';')).join('\r\n') + '\r\n';
}
