// Drives the page in Chromium, served with the policy of _headers.
//   npm install --no-save playwright && npx playwright install chromium && npm run test:browser
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';

const root = path.resolve(import.meta.dirname, '..', '..');
const policy = fs.readFileSync(path.join(root, '_headers'), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript'};
const server = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://x').pathname, file = path.join(root, name === '/' ? 'index.html' : name);
  if (!file.startsWith(root) || !types[path.extname(file)] || !fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, {'Content-Type': types[path.extname(file)], 'Content-Security-Policy': policy}).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}/`, work = fs.mkdtempSync(path.join(os.tmpdir(), 'war-ar-'));
const browser = await chromium.launch({headless: true});

async function open() {
  const context = await browser.newContext({acceptDownloads: true, viewport: {width: 1280, height: 900}, locale: 'fr-FR'});
  await context.addInitScript(() => { window.__violations = []; document.addEventListener('securitypolicyviolation', event => window.__violations.push(event.violatedDirective + ' ' + event.blockedURI)); });
  const page = await context.newPage(), problems = [];
  page.on('pageerror', error => problems.push('pageerror ' + error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push('console ' + message.text()); });
  await page.goto(origin);
  const text = selector => page.locator(selector).textContent();
  const create = async fields => {
    await page.click('#newArtist');
    for (const [name, value] of Object.entries(fields)) await page.fill(`#artistForm [name=${name}]`, value);
    await page.click('#artistForm button[type=submit]');
  };
  const card = async label => Number(await page.locator('#summary .card', {hasText: label}).locator('strong').textContent());
  const clean = async () => {
    assert.deepEqual(await page.evaluate(() => window.__violations), [], 'Content-Security-Policy violations');
    assert.deepEqual(problems, [], 'page errors');
    await context.close();
  };
  return {page, text, create, card, clean};
}

try {
  const {page, text, create, card, clean} = await open();
  assert.match(await text('#empty'), /Aucune fiche pour l’instant/);

  // A name is required; a hostile name stays text.
  await page.click('#newArtist');
  await page.evaluate(() => document.querySelector('#artistForm [name=name]').removeAttribute('required'));
  await page.click('#artistForm button[type=submit]');
  assert.match(await text('#artistError'), /nom de l’artiste est requis/);
  await page.click('#artistCancel');
  await create({name: '<img src=x onerror="window.__pwned=1">', genre: 'Test'});
  assert.equal(await page.locator('#detail img').count(), 0);
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.equal(await text('#detail h2'), '<img src=x onerror="window.__pwned=1">');
  await page.click('#detail .danger');
  await page.click('#confirmDialog button[value=ok]');
  await page.waitForFunction(() => !document.querySelector('#artists li'));
  assert.match(await text('#message'), /Fiche supprimée/);

  // An artist, a demo, a listening, a decision.
  await create({name: 'Nova Kestrel', genre: 'Rap', city: 'Lyon', link: 'https://example.com/nova', tags: 'voix, lyon', nextAction: 'Rappeler', nextActionOn: '2026-01-05'});
  assert.equal(await text('#detail h2'), 'Nova Kestrel');
  assert.equal(await card('Repéré'), 1);
  assert.equal(await card('Échéances atteintes'), 1);
  assert.match(await text('#summary .due'), /Nova Kestrel/);
  const demoForm = page.locator('#detail form', {hasText: 'Ajouter la démo'});
  await demoForm.locator('input').nth(0).fill('Nuit blanche');
  await demoForm.locator('input').nth(1).fill('https://example.com/demo');
  await demoForm.locator('button[type=submit]').click();
  assert.equal(await card('Démo reçue'), 1);
  assert.equal(await card('Démos à écouter'), 1);
  assert.match(await text('#artists .meta'), /1 démo · 1 à écouter/);
  const review = page.locator('#detail .demo');
  await review.locator('select').nth(0).selectOption('4');
  await review.locator('select').nth(1).selectOption('3.5');
  await review.locator('select').nth(3).selectOption('5');
  await review.locator('select').nth(4).selectOption('follow');
  await review.locator('button[type=submit]').click();
  assert.match(await text('#detail .demo header'), /4[.,]2\/5 — À suivre/);
  assert.equal(await card('Démos à écouter'), 0);
  const decision = page.locator('#detail form', {hasText: 'Enregistrer la décision'});
  await decision.locator('select').selectOption('talks');
  await decision.locator('input').fill('rendez-vous pris');
  await decision.locator('button[type=submit]').click();
  assert.equal(await card('En discussion'), 1);
  assert.match(await text('#detail .history li >> nth=0'), /Démo reçue → En discussion : rendez-vous pris/);
  assert.equal(await page.locator('#detail .history li').count(), 5);
  assert.equal(await page.locator('#detail a[href="https://example.com/nova"]').getAttribute('rel'), 'noopener noreferrer');

  // Filters.
  await create({name: 'Alto Mire', genre: 'Soul', tags: 'voix'});
  assert.equal(await page.locator('#artists li').count(), 2);
  await page.fill('#query', 'lyon');
  assert.deepEqual(await page.locator('#artists .name').allTextContents(), ['Nova Kestrel']);
  await page.fill('#query', '');
  await page.selectOption('#statusFilter', 'spotted');
  assert.deepEqual(await page.locator('#artists .name').allTextContents(), ['Alto Mire']);
  await page.selectOption('#statusFilter', '');
  await page.selectOption('#sort', 'name');
  assert.deepEqual(await page.locator('#artists .name').allTextContents(), ['Alto Mire', 'Nova Kestrel']);

  // Kept after a reload; exported; imported elsewhere without duplicates.
  await page.reload();
  assert.equal(await page.locator('#artists li').count(), 2);
  const [json] = await Promise.all([page.waitForEvent('download'), page.click('#exportJson')]);
  const saved = path.join(work, 'backup.json');
  await json.saveAs(saved);
  const backup = JSON.parse(fs.readFileSync(saved, 'utf8'));
  assert.deepEqual([backup.schema, backup.artists.length, backup.demos.length], ['warlike.ar.v1', 2, 1]);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('#exportCsv')]);
  assert.match(fs.readFileSync(await csv.path(), 'utf8'), /Nova Kestrel;En discussion;Rap;Lyon/);
  await clean();

  const other = await open();
  await other.create({name: 'Brume Soleil'});
  await other.page.setInputFiles('#importFile', saved);
  await other.page.waitForFunction(() => document.getElementById('message').textContent.startsWith('Import terminé'));
  assert.match(await other.text('#message'), /2 fiche\(s\) ajoutée\(s\), 0 déjà présente/);
  await other.page.setInputFiles('#importFile', saved);
  await other.page.waitForFunction(() => document.getElementById('message').textContent.includes('0 fiche(s) ajoutée(s), 2 déjà'));
  assert.equal(await other.page.locator('#artists li').count(), 3);
  fs.writeFileSync(path.join(work, 'bad.json'), '{"schema":"something else"}');
  await other.page.setInputFiles('#importFile', path.join(work, 'bad.json'));
  await other.page.waitForFunction(() => document.getElementById('message').textContent.startsWith('Import refusé'));
  assert.equal(await other.page.locator('#artists li').count(), 3);
  // Unreadable saved data is set aside, not overwritten.
  await other.page.evaluate(() => localStorage.setItem('warlike.ar.v1', '{broken'));
  await other.page.reload();
  assert.match(await other.text('#message'), /illisibles/);
  assert.equal(await other.page.evaluate(() => localStorage.getItem('warlike.ar.v1.unreadable')), '{broken');
  await other.clean();
  console.log('PASS WAR A&R — files, demos, listening, decisions, filters, reload, export, import, damaged data');
} finally {
  await browser.close();
  server.close();
  fs.rmSync(work, {recursive: true, force: true});
}
