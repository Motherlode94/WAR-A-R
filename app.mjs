// WAR A&R — the page. All data rules live in src/store.mjs; this file draws them and saves the result.
// Text from the files is always written with textContent, never as markup.
import {
  CRITERIA, STATUSES, VERDICTS, addArtist, addDemo, addNote, allTags, createState, demoScore, history, listArtists, merge,
  normalise, removeArtist, removeDemo, reviewDemo, setStatus, statusLabel, summary, toCsv, updateArtist,
} from './src/store.mjs';

const KEY = 'warlike.ar.v1', $ = id => document.getElementById(id);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const day = value => new Date(value.length === 10 ? value + 'T00:00:00' : value).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: 'numeric'});

const mark = value => value.toLocaleString('fr-FR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + '/5';

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(child => child != null && child !== false));
  return node;
}

let state = createState(), selected = null;

function say(text, bad = false) { $('message').textContent = text; $('message').classList.toggle('bad', bad); }

function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { say('Stockage du navigateur indisponible : les fiches ne seront pas conservées.', true); return; }
  if (!raw) return;
  try { state = normalise(JSON.parse(raw)); }
  catch {
    // Never overwrite what could not be read: keep it aside so it can be recovered.
    try { localStorage.setItem(KEY + '.unreadable', raw); } catch { /* nothing more can be done */ }
    say('Les fiches enregistrées étaient illisibles. Elles ont été mises de côté ; l’application repart d’une liste vide.', true);
  }
}

function commit(next, message) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); if (message) say(message); }
  catch { say('Enregistrement impossible dans ce navigateur. Fais une sauvegarde JSON maintenant.', true); }
  render();
}

// Runs a change and reports a refusal (missing name, unknown id…) instead of failing silently.
function attempt(change, message) {
  try { const result = change(); commit(result.state ?? result, message); return result; }
  catch (error) { say(error.message, true); return null; }
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], {type})), link = h('a', {href: url, download: name});
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Summary and list
function renderSummary() {
  const view = summary(state, today()), box = $('summary');
  const card = (count, label, alert) => h('div', {class: 'card' + (alert && count ? ' alert' : '')}, h('strong', {text: String(count)}), h('span', {text: label}));
  box.replaceChildren(...['spotted', 'contacted', 'demo', 'talks', 'signed'].map(id => card(view.byStatus[id], statusLabel(id))),
    card(view.toListen, 'Démos à écouter', true), card(view.due.length, 'Échéances atteintes', true));
  if (view.due.length) {
    const line = h('p', {class: 'due'}, 'À faire : ');
    view.due.slice(0, 5).forEach((item, index) => line.append(index ? ' · ' : '', h('button', {type: 'button', class: 'link', text: item.name, onclick: () => select(item.id)}), ` (${day(item.nextActionOn)}${item.nextAction ? ', ' + item.nextAction : ''})`));
    if (view.due.length > 5) line.append(` · et ${view.due.length - 5} autre(s)`);
    box.append(line);
  }
}

function renderFilters() {
  const status = $('statusFilter'), tag = $('tagFilter'), keep = [status.value, tag.value];
  status.replaceChildren(h('option', {value: '', text: 'Tous les statuts'}), ...STATUSES.map(s => h('option', {value: s.id, text: s.label})));
  tag.replaceChildren(h('option', {value: '', text: 'Toutes les étiquettes'}), ...allTags(state).map(t => h('option', {value: t, text: t})));
  status.value = keep[0]; tag.value = [...tag.options].some(o => o.value === keep[1]) ? keep[1] : '';
}

function renderList() {
  const rows = listArtists(state, {query: $('query').value, status: $('statusFilter').value, tag: $('tagFilter').value, sort: $('sort').value}), now = today();
  $('artists').replaceChildren(...rows.map(a => {
    const meta = [a.genre, a.city].filter(Boolean).join(' · ') || 'Sans précision';
    const extras = [a.demoCount ? `${a.demoCount} démo${a.demoCount > 1 ? 's' : ''}` : null, a.unheard ? `${a.unheard} à écouter` : null, a.bestScore === null ? null : mark(a.bestScore)].filter(Boolean).join(' · ');
    const due = a.nextActionOn ? h('span', {class: a.nextActionOn <= now ? 'late' : '', text: ' · échéance ' + day(a.nextActionOn)}) : null;
    return h('li', {}, h('button', {type: 'button', class: 'row', 'aria-current': a.id === selected ? 'true' : null, onclick: () => select(a.id)},
      h('span', {class: 'name', text: a.name}), h('span', {class: 'badge ' + a.status, text: statusLabel(a.status)}),
      h('span', {class: 'meta'}, meta + (extras ? ' · ' + extras : ''), due)));
  }));
  $('empty').hidden = rows.length > 0;
  $('empty').textContent = state.artists.length ? 'Aucun artiste ne correspond à ces filtres.' : 'Aucune fiche pour l’instant. Commence par « Nouvel artiste ».';
}

// ---- Detail
function renderDetail() {
  const box = $('detail'), artist = state.artists.find(a => a.id === selected);
  if (!artist) { box.replaceChildren(h('p', {class: 'muted', text: 'Choisis un artiste dans la liste pour voir sa fiche, ses démos et son historique.'})); return; }
  const fact = (label, value) => value ? [h('dt', {text: label}), h('dd', {}, value)] : [];
  const link = artist.link ? h('a', {href: artist.link, target: '_blank', rel: 'noopener noreferrer', text: artist.link}) : null;
  const mail = artist.email ? h('a', {href: 'mailto:' + artist.email, text: artist.email}) : null;
  const reason = h('input', {maxLength: 300, placeholder: 'Raison (conseillée)'});
  const choice = h('select', {}, ...STATUSES.map(s => h('option', {value: s.id, text: s.label, selected: s.id === artist.status})));
  const note = h('input', {maxLength: 2000, placeholder: 'Ajouter une note à l’historique'});
  const demoTitle = h('input', {maxLength: 80, required: true}), demoLink = h('input', {type: 'url', maxLength: 500, placeholder: 'https://'}), demoDate = h('input', {type: 'date', value: today()});
  const demos = state.demos.filter(d => d.artistId === artist.id).sort((a, b) => b.receivedOn.localeCompare(a.receivedOn));

  box.replaceChildren(
    h('h2', {text: artist.name}),
    h('p', {}, h('span', {class: 'badge ' + artist.status, text: statusLabel(artist.status)}), ' ', h('button', {type: 'button', class: 'link', text: 'Modifier la fiche', onclick: () => openArtistDialog(artist)})),
    h('dl', {class: 'facts'}, ...fact('Genre', artist.genre), ...fact('Ville', artist.city), ...fact('E-mail', mail), ...fact('Lien', link), ...fact('Repéré via', artist.source),
      ...fact('Étiquettes', artist.tags.join(', ')), ...fact('Prochaine action', [artist.nextAction, artist.nextActionOn ? day(artist.nextActionOn) : ''].filter(Boolean).join(' — ')), ...fact('Notes', artist.notes)),

    h('h3', {text: 'Décision'}),
    h('form', {class: 'inline', onsubmit: event => { event.preventDefault(); attempt(() => setStatus(state, artist.id, choice.value, reason.value), 'Statut mis à jour.'); }},
      h('label', {}, 'Statut', choice), h('label', {}, 'Raison', reason), h('button', {type: 'submit', text: 'Enregistrer la décision'})),

    h('h3', {text: `Démos (${demos.length})`}),
    ...demos.map(demo => demoCard(demo)),
    h('form', {class: 'inline', onsubmit: event => { event.preventDefault(); attempt(() => addDemo(state, artist.id, {title: demoTitle.value, link: demoLink.value, receivedOn: demoDate.value}), 'Démo ajoutée.'); }},
      h('label', {}, 'Titre de la démo', demoTitle), h('label', {}, 'Lien d’écoute', demoLink), h('label', {}, 'Reçue le', demoDate), h('button', {type: 'submit', text: 'Ajouter la démo'})),

    h('h3', {text: 'Historique'}),
    h('form', {class: 'inline', onsubmit: event => { event.preventDefault(); attempt(() => addNote(state, artist.id, note.value), 'Note ajoutée.'); }}, h('label', {}, 'Note', note), h('button', {type: 'submit', text: 'Ajouter'})),
    h('ul', {class: 'history'}, ...history(state, artist.id).map(entry => h('li', {}, h('time', {dateTime: entry.at, text: day(entry.at)}), entry.detail))),

    h('h3', {text: 'Suppression'}),
    h('button', {type: 'button', class: 'danger', text: 'Supprimer cette fiche', onclick: () => confirm(`Supprimer la fiche de ${artist.name}, ses démos et son historique ? C’est définitif, sauf sauvegarde JSON.`, () => { selected = null; attempt(() => removeArtist(state, artist.id), 'Fiche supprimée.'); })}));
}

function demoCard(demo) {
  const score = demoScore(demo), verdict = VERDICTS.find(v => v.id === demo.verdict)?.label;
  const fields = Object.fromEntries(CRITERIA.map(c => [c.id, h('select', {}, h('option', {value: '', text: '—'}), ...Array.from({length: 11}, (_, i) => h('option', {value: String(i / 2), text: (i / 2).toLocaleString('fr-FR'), selected: demo.scores[c.id] === i / 2})))]));
  const choice = h('select', {}, h('option', {value: '', text: 'Sans verdict'}), ...VERDICTS.map(v => h('option', {value: v.id, text: v.label, selected: v.id === demo.verdict})));
  const notes = h('input', {maxLength: 2000, value: demo.notes});
  const status = !demo.listened ? 'À écouter' : (score === null ? 'Écoutée' : mark(score)) + (verdict ? ' — ' + verdict : '');
  return h('article', {class: 'demo'},
    h('header', {}, h('strong', {text: demo.title}), h('span', {class: demo.listened ? 'muted' : 'late', text: `Reçue le ${day(demo.receivedOn)} · ${status}`})),
    demo.link ? h('p', {}, h('a', {href: demo.link, target: '_blank', rel: 'noopener noreferrer', text: 'Ouvrir le lien d’écoute'})) : null,
    h('form', {onsubmit: event => { event.preventDefault(); attempt(() => reviewDemo(state, demo.id, {scores: Object.fromEntries(CRITERIA.map(c => [c.id, fields[c.id].value])), verdict: choice.value, notes: notes.value}), 'Écoute enregistrée.'); }},
      h('div', {class: 'scores'}, ...CRITERIA.map(c => h('label', {}, c.label, fields[c.id])), h('label', {}, 'Verdict', choice)),
      h('label', {}, 'Remarques', notes),
      h('div', {class: 'buttons'}, h('button', {type: 'button', text: 'Retirer', onclick: () => confirm(`Retirer la démo « ${demo.title} » ?`, () => attempt(() => removeDemo(state, demo.id), 'Démo retirée.'))}), h('button', {type: 'submit', text: 'Enregistrer l’écoute'}))));
}

// ---- Dialogs
let editing = null;
function openArtistDialog(artist = null) {
  editing = artist; $('artistError').textContent = '';
  $('artistDialogTitle').textContent = artist ? 'Modifier la fiche' : 'Nouvel artiste';
  const form = $('artistForm');
  form.reset();
  if (artist) for (const name of ['name', 'genre', 'city', 'email', 'link', 'source', 'nextAction', 'nextActionOn', 'notes']) form.elements[name].value = artist[name];
  if (artist) form.elements.tags.value = artist.tags.join(', ');
  $('artistDialog').showModal();
}
$('artistCancel').addEventListener('click', () => $('artistDialog').close());
$('artistForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData($('artistForm')));
  try {
    const result = editing ? updateArtist(state, editing.id, input) : addArtist(state, input);
    selected = result.artist.id;
    $('artistDialog').close();
    commit(result.state, editing ? 'Fiche mise à jour.' : 'Fiche créée.');
  } catch (error) { $('artistError').textContent = error.message; }
});

let confirmed = null;
function confirm(text, action) { $('confirmText').textContent = text; confirmed = action; $('confirmDialog').showModal(); }
$('confirmDialog').addEventListener('close', () => { if ($('confirmDialog').returnValue === 'ok' && confirmed) confirmed(); confirmed = null; });

// ---- Wiring
function select(id) { selected = id; render(); }
function render() { renderSummary(); renderFilters(); renderList(); renderDetail(); }

$('newArtist').addEventListener('click', () => openArtistDialog());
for (const id of ['query', 'statusFilter', 'tagFilter', 'sort']) $(id).addEventListener('input', renderList);
$('exportJson').addEventListener('click', () => download(`war-ar-${today()}.json`, JSON.stringify(state, null, 2), 'application/json'));
$('exportCsv').addEventListener('click', () => download(`war-ar-${today()}.csv`, '\ufeff' + toCsv(state), 'text/csv;charset=utf-8'));
$('importFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw Error('Fichier trop volumineux');
    const result = merge(state, JSON.parse(await file.text()));
    commit(result.state, `Import terminé : ${result.added} fiche(s) ajoutée(s), ${result.known} déjà présente(s) et laissée(s) telle(s) quelle(s).`);
  } catch (error) { say('Import refusé : ' + (error instanceof SyntaxError ? 'ce fichier n’est pas un JSON valide' : error.message), true); }
});
// Another tab changed the files: show its version rather than overwrite it later.
window.addEventListener('storage', event => { if (event.key === KEY && event.newValue) { try { state = normalise(JSON.parse(event.newValue)); render(); } catch { /* keep what is on screen */ } } });

load();
render();
