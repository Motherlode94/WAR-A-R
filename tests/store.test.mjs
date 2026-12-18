import test from 'node:test';
import assert from 'node:assert/strict';
import {addArtist, addDemo, addNote, allTags, createState, demoScore, history, listArtists, merge, normalise, removeArtist, removeDemo, reviewDemo, setStatus, summary, toCsv, updateArtist, webLink} from '../src/store.mjs';

// Predictable ids and times so the tests read like a story. No name here is a real artist.
function story() {
  let n = 0, state = createState();
  const id = () => 'id-' + (++n), at = day => `2026-03-${String(day).padStart(2, '0')}T10:00:00.000Z`;
  const step = result => { state = result.state ?? result; return result; };
  return {id, at, step, get state() { return state; }};
}

test('an artist is created as spotted, with cleaned fields', () => {
  const s = story();
  const {artist} = s.step(addArtist(s.state, {name: '  Nova Kestrel  ', genre: 'Rap', email: 'not-an-email', link: 'javascript:alert(1)', tags: 'Drill, rap, DRILL, ', nextActionOn: '2026-03-10', nextAction: 'Relancer'}, s.at(1), s.id));
  assert.deepEqual([artist.name, artist.status, artist.email, artist.link, artist.tags, artist.nextActionOn], ['Nova Kestrel', 'spotted', '', '', ['drill', 'rap'], '2026-03-10']);
  assert.throws(() => addArtist(s.state, {name: '   '}), /nom de l’artiste est requis/);
  assert.equal(webLink('https://example.com/a b'), 'https://example.com/a%20b');
  assert.equal(webLink('ftp://example.com'), '');
  assert.deepEqual(history(s.state, artist.id).map(e => e.kind), ['created']);
});

test('every change of status is recorded with its reason', () => {
  const s = story();
  const {artist} = s.step(addArtist(s.state, {name: 'Nova Kestrel'}, s.at(1), s.id));
  s.step(setStatus(s.state, artist.id, 'contacted', 'message envoyé', s.at(2), s.id));
  s.step(setStatus(s.state, artist.id, 'declined', 'pas le bon moment', s.at(5), s.id));
  assert.deepEqual(history(s.state, artist.id).map(e => e.detail), ['Contacté → Refusé : pas le bon moment', 'Repéré → Contacté : message envoyé', 'Fiche créée']);
  const before = s.state;
  assert.equal(setStatus(s.state, artist.id, 'declined', '', s.at(6), s.id).state, before, 'same status: nothing is logged');
  assert.throws(() => setStatus(s.state, artist.id, 'famous'), /Statut inconnu/);
  assert.throws(() => setStatus(s.state, 'nobody', 'signed'), /Artiste introuvable/);
});

test('a first demo moves the artist forward; reviewing it gives a score and a trace', () => {
  const s = story();
  const {artist} = s.step(addArtist(s.state, {name: 'Nova Kestrel'}, s.at(1), s.id));
  const {demo} = s.step(addDemo(s.state, artist.id, {title: 'Nuit blanche', link: 'https://example.com/demo', receivedOn: '2026-03-02'}, s.at(2), s.id));
  assert.equal(s.state.artists[0].status, 'demo');
  assert.equal(demoScore(demo), null);
  assert.equal(summary(s.state, '2026-03-03').toListen, 1);
  const reviewed = s.step(reviewDemo(s.state, demo.id, {scores: {voice: 4, production: 3.3, originality: '', potential: 9}, verdict: 'follow', notes: 'Refrain fort'}, s.at(3), s.id)).demo;
  assert.deepEqual(reviewed.scores, {voice: 4, production: 3.5, potential: 5}, 'half-point steps, capped at 5, unscored criteria left out');
  assert.equal(demoScore(reviewed).toFixed(2), '4.17');
  assert.equal(summary(s.state, '2026-03-03').toListen, 0);
  assert.equal(history(s.state, artist.id)[0].detail, 'Écoute de « Nuit blanche » : 4.2/5 — À suivre');
  // A signed artist sending another demo is not sent back to "demo received".
  s.step(setStatus(s.state, artist.id, 'signed', 'contrat signé', s.at(4), s.id));
  s.step(addDemo(s.state, artist.id, {title: 'Deuxième titre'}, s.at(5), s.id));
  assert.equal(s.state.artists[0].status, 'signed');
  assert.throws(() => addDemo(s.state, artist.id, {title: ''}), /titre de la démo/);
  assert.throws(() => reviewDemo(s.state, demo.id, {verdict: 'maybe'}), /Verdict inconnu/);
  s.step(removeDemo(s.state, demo.id));
  assert.equal(s.state.demos.length, 1);
});

test('the summary shows what needs attention today, open files only', () => {
  const s = story(), make = (name, input = {}) => s.step(addArtist(s.state, {name, ...input}, s.at(1), s.id)).artist;
  const late = make('Alto Mire', {nextActionOn: '2026-03-04', nextAction: 'Rappeler'}), today = make('Brume Soleil', {nextActionOn: '2026-03-06'});
  make('Cendre Vive', {nextActionOn: '2026-03-20'});
  const closed = make('Dune Écho', {nextActionOn: '2026-03-01'});
  s.step(addDemo(s.state, closed.id, {title: 'Ancienne démo'}, s.at(2), s.id));
  s.step(setStatus(s.state, closed.id, 'declined', '', s.at(3), s.id));
  const view = summary(s.state, '2026-03-06');
  assert.deepEqual(view.due.map(a => a.name), ['Alto Mire', 'Brume Soleil']);
  assert.equal(view.toListen, 0, 'a demo from a declined artist is not waiting to be heard');
  assert.deepEqual([view.artists, view.byStatus.spotted, view.byStatus.declined], [4, 3, 1]);
  assert.equal(late.nextAction, 'Rappeler');
  assert.equal(today.status, 'spotted');
});

test('search, filters and sorting', () => {
  const s = story(), make = (input, day) => s.step(addArtist(s.state, input, s.at(day), s.id)).artist;
  const a = make({name: 'Zéphyr Noir', genre: 'Trap', tags: 'paris'}, 1), b = make({name: 'Alto Mire', genre: 'Soul', city: 'Lyon', tags: 'voix'}, 2), c = make({name: 'Écho Vif', genre: 'Trap', tags: 'paris, voix'}, 3);
  const demo = s.step(addDemo(s.state, a.id, {title: 'Titre'}, s.at(4), s.id)).demo;
  s.step(reviewDemo(s.state, demo.id, {scores: {voice: 5}}, s.at(5), s.id));
  const names = options => listArtists(s.state, options).map(x => x.name);
  assert.deepEqual(names({sort: 'name'}), ['Alto Mire', 'Écho Vif', 'Zéphyr Noir'], 'French alphabetical order');
  assert.deepEqual(names({sort: 'activity'}), ['Zéphyr Noir', 'Écho Vif', 'Alto Mire']);
  assert.deepEqual(names({sort: 'score'})[0], 'Zéphyr Noir');
  assert.deepEqual(names({query: 'lyon'}), ['Alto Mire']);
  assert.deepEqual(names({query: 'TRAP', sort: 'name'}), ['Écho Vif', 'Zéphyr Noir']);
  assert.deepEqual(names({tag: 'voix', sort: 'name'}), ['Alto Mire', 'Écho Vif']);
  assert.deepEqual(names({status: 'demo'}), ['Zéphyr Noir']);
  assert.deepEqual(allTags(s.state), ['paris', 'voix']);
  assert.equal(listArtists(s.state, {query: 'zéphyr'})[0].bestScore, 5);
  s.step(updateArtist(s.state, b.id, {city: 'Marseille'}, s.at(6)));
  assert.deepEqual(names({query: 'lyon'}), []);
  assert.equal(s.state.artists.find(x => x.id === b.id).tags[0], 'voix', 'fields not given are kept');
  s.step(addNote(s.state, c.id, 'Vu en concert', s.at(7), s.id));
  assert.equal(names({sort: 'activity'})[0], 'Écho Vif');
  s.step(removeArtist(s.state, a.id));
  assert.deepEqual([s.state.artists.length, s.state.demos.length, s.state.events.filter(e => e.artistId === a.id).length], [2, 0, 0]);
});

test('saved data is checked on reading: damaged or hostile entries are dropped', () => {
  const s = story(), artist = s.step(addArtist(s.state, {name: 'Nova Kestrel', link: 'https://example.com'}, s.at(1), s.id)).artist;
  s.step(addDemo(s.state, artist.id, {title: 'Titre'}, s.at(2), s.id));
  assert.deepEqual(normalise(JSON.parse(JSON.stringify(s.state))), s.state, 'a state survives a round trip unchanged');
  for (const bad of [null, [], {}, {schema: 'other', artists: [], demos: [], events: []}, {schema: 'warlike.ar.v1', artists: 'x', demos: [], events: []}])
    assert.throws(() => normalise(bad), /non reconnues/);
  const dirty = JSON.parse(JSON.stringify(s.state));
  dirty.artists.push({id: 'x y', name: 'bad id'}, {id: artist.id, name: 'duplicate'}, {id: 'ok-2', name: '<img src=x onerror=alert(1)>', status: 'hacked', link: 'javascript:alert(1)', tags: ['A', 5, 'a']}, 'text');
  dirty.demos.push({id: 'd-orphan', artistId: 'nobody', title: 'x'}, {id: 'd-2', artistId: 'ok-2', title: 'T', scores: {voice: 99, hack: 1}, verdict: 'x', listened: 'yes'});
  dirty.events.push({id: 'e-x', artistId: 'ok-2', kind: 'unknown', at: s.at(1)}, {id: 'e-y', artistId: 'ok-2', kind: 'note', at: 'never'});
  const clean = normalise(dirty), added = clean.artists.find(a => a.id === 'ok-2');
  assert.equal(clean.artists.length, 2);
  assert.deepEqual([added.name, added.status, added.link, added.tags], ['<img src=x onerror=alert(1)>', 'spotted', '', ['a']], 'text is kept as text; the page never writes it as markup');
  assert.deepEqual(clean.demos.find(d => d.id === 'd-2').scores, {voice: 5});
  assert.equal(clean.demos.find(d => d.id === 'd-2').listened, false);
  assert.equal(clean.demos.some(d => d.id === 'd-orphan'), false);
  assert.equal(clean.events.length, s.state.events.length);
});

test('importing adds what is new and leaves existing files alone', () => {
  const mine = story(), theirs = story();
  const kept = mine.step(addArtist(mine.state, {name: 'Nova Kestrel', notes: 'ma version'}, mine.at(1), mine.id)).artist;
  theirs.step(addArtist(theirs.state, {name: 'Nova Kestrel', notes: 'autre version'}, theirs.at(1), theirs.id));
  let other = 0;
  const fresh = theirs.step(addArtist(theirs.state, {name: 'Alto Mire'}, theirs.at(2), () => 'other-' + (++other))).artist;
  theirs.step(addDemo(theirs.state, fresh.id, {title: 'Titre'}, theirs.at(3), () => 'other-' + (++other)));
  const result = merge(mine.state, JSON.parse(JSON.stringify(theirs.state)));
  assert.deepEqual([result.added, result.known], [1, 1]);
  assert.equal(result.state.artists.find(a => a.id === kept.id).notes, 'ma version');
  assert.deepEqual([result.state.artists.length, result.state.demos.length], [2, 1]);
  assert.throws(() => merge(mine.state, {nope: true}), /non reconnues/);
});

test('spreadsheet export escapes separators and defuses formulas', () => {
  const s = story();
  s.step(addArtist(s.state, {name: '=HYPERLINK("http://x")', genre: 'Rap; trap', notes: 'ligne 1\nligne "2"', tags: 'a,b'}, s.at(1), s.id));
  s.step(addArtist(s.state, {name: 'Alto Mire', nextAction: '-10% ?', city: '@home'}, s.at(2), s.id));
  const lines = toCsv(s.state).split('\r\n');
  assert.equal(lines[0], 'Nom;Statut;Genre;Ville;E-mail;Lien;Source;Étiquettes;Démos;Meilleure note;Prochaine action;Échéance;Notes');
  assert.ok(lines.includes('Alto Mire;Repéré;;\'@home;;;;;0;;\'-10% ?;;'), 'cells starting with @ or - are defused');
  assert.ok(lines.some(line => line.startsWith('"\'=HYPERLINK(""http://x"")";Repéré;"Rap; trap";')), 'a formula becomes text, quotes are doubled');
  assert.ok(toCsv(s.state).includes('"ligne 1\nligne ""2"""'));
});
