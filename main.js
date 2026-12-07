'use strict';
/*
 * Massline: the endless list and the cadre of ten, spun off from CORE.
 *
 * The list is one markdown file (Massline.md by default), made on first use, in this format:
 *   > - [ ] `2026-12-01` Send the chapter to the editors ^m-3f9a      (cadre, in the callout)
 *   - [ ] `2027-01-02 20:00` Grant application                         (massline)
 *   - [x] `2026-12-05` Ask about the archive                           (finished, dated by when)
 * Title, date, cadre and done live on the line. An item that has a page carries a hidden block id
 * at the end of its line (^m-3f9a). Its page, in the pages folder, holds the same id in its
 * `massline` property, plus `attached` (desks, articles, projects, notes; the first one is where the
 * desk's cadre click goes), `subdeadlines`, and whatever notes you write under the control strip.
 *
 * The writing desk (corpus.o, or the older CORE), when it is enabled, reads and writes the list through
 * app.plugins.plugins.massline.api, and lends its desks and projects as things to attach.
 * Plain CommonJS, no build step.
 */
const obsidian = require('obsidian');
const { ItemView, Notice, PluginSettingTab, Setting, TFile, TFolder, normalizePath, MarkdownRenderChild, FuzzySuggestModal } = obsidian;

const VIEW = 'massline-view';
const BLOCK = 'massline';
const DEFAULTS = { masslineFile: 'Massline.md', pagesFolder: 'Massline items', cadreSize: 10, hideProps: true };

// ================================================================ dates (as massline.html read them)
const pad = n => ('0' + n).slice(-2);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function todayDate() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
const today = () => isoOf(todayDate());

/** Loose dates: today, tom, +3, fri, 2026-11-01, 11/1, 1101, nov 1, 1 nov, feb 1 2028, 12월 24일 (목). */
function parseDue(s) {
  s = (s || '').trim().toLowerCase();
  if (!s) return '';
  const now = todayDate();
  const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  let wd = -1;
  s = s.replace(/\(([월화수목금토일])\)|([월화수목금토일])요일/g, (a, b, c) => { wd = '일월화수목금토'.indexOf(b || c); return ' '; });
  s = s.replace(/,/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\b(of|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?(?=\s|$)/, (a, w) => { wd = days.indexOf(w); return ''; }).trim();
  if (!s) { if (wd < 0) return null; const w0 = new Date(now); w0.setDate(w0.getDate() + (wd - now.getDay() + 7) % 7); return isoOf(w0); }
  if (/^\d+( \d+){1,2}$/.test(s)) s = s.replace(/ /g, '.');
  const monthIndex = w => MONTHS.findIndex(m => w.indexOf(m) === 0);
  const exact = (y, m, d) => { const dt = new Date(y, m - 1, d); return dt.getMonth() !== m - 1 || dt.getDate() !== d ? null : isoOf(dt); };
  const roll = (m, d) => {
    let dt = new Date(now.getFullYear(), m - 1, d);
    if (dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    if (dt < now) dt = new Date(now.getFullYear() + 1, m - 1, d);
    return isoOf(dt);
  };
  if (s === 'today') return isoOf(now);
  if (s === 'tomorrow' || s === 'tom') { const t = new Date(now); t.setDate(t.getDate() + 1); return isoOf(t); }
  let m;
  if ((m = s.match(/^\+(\d{1,3})$/))) { const r = new Date(now); r.setDate(r.getDate() + +m[1]); return isoOf(r); }
  if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/))) return exact(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return exact(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4}|\d{2})$/))) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return +m[1] > 12 ? exact(y, +m[2], +m[1]) : exact(y, +m[1], +m[2]); }
  if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})$/))) return +m[1] > 12 ? roll(+m[2], +m[1]) : roll(+m[1], +m[2]);
  if ((m = s.match(/^([a-z]{3,9})\.?\s*(\d{1,2})\s+(\d{4})$/))) { const i = monthIndex(m[1]); if (i >= 0) return exact(+m[3], i + 1, +m[2]); }
  if ((m = s.match(/^(\d{1,2})\s*([a-z]{3,9})\.?\s+(\d{4})$/))) { const j = monthIndex(m[2]); if (j >= 0) return exact(+m[3], j + 1, +m[1]); }
  if ((m = s.match(/^(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/))) return m[1] ? exact(+m[1], +m[2], +m[3]) : roll(+m[2], +m[3]);
  if ((m = s.match(/^(\d{2})(\d{2})$/))) return roll(+m[1], +m[2]);
  if ((m = s.match(/^([a-z]{3,9})\.?\s*(\d{1,2})$/))) { const i = monthIndex(m[1]); if (i >= 0) return roll(i + 1, +m[2]); }
  if ((m = s.match(/^(\d{1,2})\s*([a-z]{3,9})$/))) { const j = monthIndex(m[2]); if (j >= 0) return roll(j + 1, +m[1]); }
  return null;
}
/** A date with an optional time: "dec 3 14:00", "tom 9am", "nov 1 at 3pm"; a time alone means today. null if it doesn't parse. */
function parseWhen(s) {
  s = (s || '').trim().toLowerCase();
  if (!s) return { due: '', time: '' };
  let time = '';
  const tm = s.match(/(?:^|[\s@,]+)(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (tm && (tm[2] || tm[3])) {
    let h = +tm[1]; const mi = tm[2] ? +tm[2] : 0;
    if (tm[3]) { if (h < 1 || h > 12) return null; if (tm[3] === 'pm' && h < 12) h += 12; if (tm[3] === 'am' && h === 12) h = 0; }
    if (h > 23 || mi > 59) return null;
    time = pad(h) + ':' + pad(mi);
    s = s.slice(0, tm.index).trim();
  }
  const due = s ? parseDue(s) : today();
  if (due === null) return null;
  return { due, time };
}
const whenOf = t => t.due ? t.due + (t.time ? ' ' + t.time : '') : '';
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function daysOut(iso) { return iso ? Math.round((new Date(iso + 'T00:00:00') - todayDate()) / 86400000) : Infinity; }
function shortDate(iso) { if (!iso) return ''; const p = iso.split('-'); return MONTH_SHORT[+p[1] - 1] + ' ' + (+p[2]); }
/** "today 14:00", "+3" (overdue by three days), "Dec 10", with a class: over, soon or ''. */
function dueLabel(t) {
  const d = daysOut(t.due), tt = t.time ? ' ' + t.time : '';
  if (!t.due) return { text: '', cls: 'none' };
  if (d < 0) return { text: '+' + (-d), cls: 'over' };
  if (d === 0) return { text: 'today' + tt, cls: t.time && t.time < nowHM() ? 'over' : 'soon' };
  return { text: shortDate(t.due) + tt, cls: d <= 14 ? 'soon' : '' };
}

// ================================================================ the list file
const unlink = t => String(t).replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (a, b, c) => c || b.split('/').pop());
const cleanName = s => String(s).replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
const ID_RE = /\s+\^(m-[a-z0-9]+)\s*$/;

/** Lines -> items {id, pid, text, due, time, cadre, done}. loose: also take plain lines (pasted notes). */
function parseList(text, loose) {
  const out = []; let seq = 0;
  String(text || '').split(/\r?\n/).forEach(raw => {
    const line = raw.trim();
    if (!line) return;
    const m = raw.match(/^\s*(>\s*)?[-*]\s*\[( |x|X)\]\s*(.*)$/);
    let cadre = false, isDone = false, body;
    if (m) { cadre = !!m[1]; isDone = m[2].toLowerCase() === 'x'; body = m[3].trim(); }
    else if (loose) {
      if (/^#/.test(line) || /^>\s*\[!/.test(line) || /^-{3,}$/.test(line) || /^<!--/.test(line)) return;
      body = line.replace(/^[-*>\s]+/, '').trim();
    } else return;
    let pid = '';
    const id = ID_RE.exec(body);
    if (id) { pid = id[1]; body = body.slice(0, id.index).trim(); }
    if (!body) return;
    let due = '', time = '', done = '';
    const d = body.match(/`(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?`/) || body.match(/\b(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\b/);
    if (d) { body = body.replace(d[0], '').trim(); if (isDone) done = d[1]; else { due = d[1]; time = d[2] ? ('0' + d[2]).slice(-5) : ''; } }
    if (isDone && !done) done = today();
    if (!body) return;
    out.push({ id: ++seq, pid, text: body, due, time, cadre, done });
  });
  return out;
}
function byDate(a, b) {
  const x = a.due ? a.due + ' ' + (a.time || '99:99') : '9999-99-99', y = b.due ? b.due + ' ' + (b.time || '99:99') : '9999-99-99';
  return x !== y ? (x < y ? -1 : 1) : (a.id || 0) - (b.id || 0);
}
function byDone(a, b) { return a.done !== b.done ? (a.done < b.done ? 1 : -1) : (a.id || 0) - (b.id || 0); }
function toMarkdown(items, size) {
  const live = items.filter(t => !t.done);
  const cadre = live.filter(t => t.cadre).sort(byDate);
  const mass = live.filter(t => !t.cadre).sort(byDate);
  const dated = mass.filter(t => t.due), undated = mass.filter(t => !t.due);
  const fin = items.filter(t => t.done).sort(byDone);
  const tail = t => t.text + (t.pid ? ' ^' + t.pid : '');
  const line = t => '- [ ] ' + (t.due ? '`' + whenOf(t) + '` ' : '') + tail(t);
  return '# Massline\n\n'
    + '> [!danger]+ Cadre — ' + cadre.length + ' of ' + (size || 10) + ' slots filled\n'
    + (cadre.map(t => '> ' + line(t)).join('\n') || '> ')
    + '\n\n## Dated\n\n' + dated.map(line).join('\n')
    + '\n\n## Undated\n\n' + undated.map(line).join('\n')
    + '\n\n## Finished\n\n'
    + fin.map(t => '- [x] `' + t.done + '` ' + tail(t)).join('\n') + '\n';
}

// ================================================================ sub-deadlines and attachments, as page properties
/** "[ ] 2026-12-10 14:00 draft to the editors" -> {done, due, time, text} */
function parseSub(s) {
  let rest = String(s == null ? '' : s).trim(), done = false;
  const m = /^\[( |x|X)\]\s*(.*)$/.exec(rest);
  if (m) { done = m[1] !== ' '; rest = m[2]; }
  const d = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\s*/.exec(rest);
  return { done, due: d ? d[1] : '', time: d && d[2] ? ('0' + d[2]).slice(-5) : '', text: (d ? rest.slice(d[0].length) : rest).trim() };
}
const subString = s => `[${s.done ? 'x' : ' '}] ` + (s.due ? whenOf(s) + ' ' : '') + s.text;
const asList = v => v == null || v === '' ? [] : Array.isArray(v) ? v.map(String).filter(Boolean) : [String(v)];

// ================================================================ the plugin
module.exports = class MasslinePlugin extends obsidian.Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.items = [];
    this.events = new obsidian.Events();
    this.api = makeApi(this);
    this.registerView(VIEW, leaf => new MasslineView(leaf, this));
    this.registerMarkdownCodeBlockProcessor(BLOCK, (src, el, ctx) => ctx.addChild(new Strip(el, this, ctx.sourcePath)));
    this.addSettingTab(new MasslineSettings(this.app, this));
    this.addRibbonIcon('list-checks', 'Open the Massline', () => this.open(true));
    this.addCommand({ id: 'open', name: 'Open the list', callback: () => this.open(true) });
    this.addCommand({ id: 'open-item-page', name: 'Open an item\'s page', callback: () => new ItemSuggest(this.app, this, t => this.openPage(t)).open() });
    this.addCommand({ id: 'attach-to-item', name: 'Attach this note to an item', checkCallback: chk => {
      const f = this.app.workspace.getActiveFile(); if (!f) return false;
      if (!chk) new ItemSuggest(this.app, this, async t => { await this.attach(t, this.linkRef(f)); new Notice(`Attached to ${unlink(t.text)}`); }).open();
      return true;
    } });
    document.body.toggleClass('ml-hide-props', !!this.settings.hideProps);

    const soon = obsidian.debounce(() => this.changed(), 250, true);
    this.registerEvent(this.app.vault.on('modify', async f => { if (f.path === this.listPath()) { await this.reload(); } }));
    this.registerEvent(this.app.metadataCache.on('changed', f => { if (this.isPage(f)) soon(); }));
    this.registerEvent(this.app.vault.on('delete', f => { if (this.isPage(f)) soon(); }));
    this.registerEvent(this.app.vault.on('rename', (f, old) => this.followRename(f, old)));
    this.app.workspace.onLayoutReady(() => this.reload());
  }
  onunload() { document.body.removeClass('ml-hide-props'); }
  async saveSettings() { await this.saveData(this.settings); document.body.toggleClass('ml-hide-props', !!this.settings.hideProps); this.loaded = false; await this.reload(true); }

  /** The writing desk, if one is enabled (corpus.o, or the older CORE): desks, projects and opening them. */
  core() {
    const get = id => this.app.plugins && this.app.plugins.getPlugin && this.app.plugins.getPlugin(id);
    for (const id of ['corpus-o', 'core']) { const c = get(id); if (c && typeof c.deskChoices === 'function') return c; }
    return null;
  }
  size() { return Math.max(1, +this.settings.cadreSize || 10); }

  // ------------------------------------------------------------ list
  listPath() { return normalizePath(this.settings.masslineFile); }
  file() { const f = this.app.vault.getAbstractFileByPath(this.listPath()); return f instanceof TFile ? f : null; }
  /** Read the list; views redraw only when the text changed (CORE reads often), or when forced. */
  async reload(force) {
    const f = this.file();
    const text = f ? await this.app.vault.read(f) : null;
    const same = this.loaded && text === this.lastText;
    this.lastText = text; this.loaded = true;
    if (!same) this.items = text === null ? [] : parseList(text);
    if (!same || force) this.changed();
    return this.items;
  }
  changed() { this.events.trigger('changed'); }
  /** Read the file fresh, change the items, write it back. fn returning false cancels. */
  /** The list file, made (with its folders) if it doesn't exist yet. */
  async ensureFile() {
    let f = this.file();
    if (f) return f;
    const path = this.listPath(), dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (dir) await this.ensureFolder(dir);
    try { f = await this.app.vault.create(path, toMarkdown([], this.size())); } catch (e) { new Notice('Could not make the Massline file at ' + path + ': ' + (e && e.message || e)); return null; }
    return f;
  }
  async mutate(fn) {
    const f = await this.ensureFile();
    if (!f) return false;
    let ok = true;
    await this.app.vault.process(f, text => {
      const ts = parseList(text);
      if (fn(ts) === false) { ok = false; return text; }
      for (const t of ts) { t.text = String(t.text || '').trim(); t.due = t.due || ''; t.time = t.due ? t.time || '' : ''; t.done = t.done || ''; t.cadre = !t.done && !!t.cadre; t.pid = t.pid || ''; }
      return toMarkdown(ts.filter(t => t.text), this.size());
    });
    await this.reload();
    return ok;
  }
  /** The same item in a freshly parsed list: by its id if it has one, else by its text (and date, and done). */
  find(ts, item) {
    if (!item) return null;
    if (item.pid) return ts.find(t => t.pid === item.pid) || null;
    return ts.find(t => t.text === item.text && !!t.done === !!item.done && (t.due || '') === (item.due || ''))
      || ts.find(t => t.text === item.text && !!t.done === !!item.done) || ts.find(t => t.text === item.text) || null;
  }
  update(item, fn) { return this.mutate(ts => { const t = this.find(ts, item); if (!t) { new Notice('That item is no longer on the Massline.'); return false; } return fn(t, ts); }); }
  liveCadre(ts) { return (ts || this.items).filter(t => t.cadre && !t.done).length; }
  add(text, due, time, cadre) {
    return this.mutate(ts => {
      const full = this.liveCadre(ts) >= this.size();
      if (cadre && full) new Notice('The cadre is full, so it went into the Massline.');
      ts.push({ id: 1e6 + ts.length, pid: '', text, due: due || '', time: time || '', cadre: !!cadre && !full, done: '' });
    });
  }
  toggleCadre(item) {
    return this.update(item, (t, ts) => {
      if (!t.cadre && this.liveCadre(ts) >= this.size()) { new Notice(`The cadre is full. Finish one of the ${this.size()} first.`); return false; }
      t.cadre = !t.cadre;
    });
  }
  finish(item) { return this.update(item, t => { const was = t.cadre; t.done = today(); t.cadre = false; if (was) new Notice('Finished. A cadre slot is open.'); }); }
  unfinish(item) { return this.update(item, t => { t.done = ''; }); }
  setWhen(item, w) { return this.update(item, t => { t.due = w.due; t.time = w.due ? w.time : ''; }); }
  drop(item) {
    const page = this.pageOf(item);
    return this.mutate(ts => { const t = this.find(ts, item); if (!t) return false; ts.splice(ts.indexOf(t), 1); })
      .then(ok => { if (ok && page) new Notice(`Dropped. Its page stays in ${this.settings.pagesFolder}.`); return ok; });
  }
  async retitle(item, text) {
    text = String(text || '').trim();
    if (!text || text === item.text) return;
    const ok = await this.update(item, t => { t.text = text; });
    const page = ok && this.pageOf(item);
    if (page) {
      const base = cleanName(unlink(text)) || 'Item';
      if (base !== page.basename) {
        const path = this.freePath(base, page);
        try { await this.app.fileManager.renameFile(page, path); } catch (e) { console.error('Massline rename', e); }
      }
    }
  }

  // ------------------------------------------------------------ pages
  pagesDir() { return normalizePath(this.settings.pagesFolder); }
  isPage(f) { return f instanceof TFile && f.extension === 'md' && f.path.startsWith(this.pagesDir() + '/'); }
  fm(f) { return (f && (this.app.metadataCache.getFileCache(f) || {}).frontmatter) || {}; }
  pages() { return this.app.vault.getMarkdownFiles().filter(f => this.isPage(f)); }
  pageOf(item) {
    const pid = typeof item === 'string' ? item : item && item.pid;
    if (!pid) return null;
    return this.pages().find(f => String(this.fm(f).massline || '') === pid) || null;
  }
  /** What a page adds to an item: {page, attached: [ref], subs: [{done, due, time, text}]} */
  info(item) {
    const page = this.pageOf(item), fm = this.fm(page);
    return { page, attached: asList(fm.attached), subs: asList(fm.subdeadlines).map(parseSub).filter(s => s.text || s.due) };
  }
  freePath(base, self) {
    const dir = this.pagesDir();
    let path = normalizePath(`${dir}/${base}.md`);
    for (let i = 2; ; i++) { const x = this.app.vault.getAbstractFileByPath(path); if (!x || x === self) return path; path = normalizePath(`${dir}/${base} ${i}.md`); }
  }
  newId() {
    const used = new Set([...this.items.map(t => t.pid), ...this.pages().map(f => String(this.fm(f).massline || ''))]);
    let id; do id = 'm-' + Math.random().toString(36).slice(2, 6); while (used.has(id) || id.length < 6);
    return id;
  }
  async ensureFolder(path) {
    const parts = path.split('/'); let cur = '';
    for (const p of parts) { cur = cur ? cur + '/' + p : p; if (!this.app.vault.getAbstractFileByPath(cur)) await this.app.vault.createFolder(cur).catch(() => {}); }
  }
  /** The item's page, made (and its id put on its line) if it has none yet. */
  async ensurePage(item) {
    let f = this.pageOf(item);
    if (f) return f;
    const pid = item.pid || this.newId();
    if (!item.pid) {
      const ok = await this.update(item, t => { t.pid = pid; });
      if (!ok) return null;
      item.pid = pid;
    }
    await this.ensureFolder(this.pagesDir());
    const body = ['---', `massline: ${pid}`, 'attached: []', 'subdeadlines: []', 'cssclasses:', '  - massline-item', `created: ${today()}`, '---', '', '```' + BLOCK, '```', '', ''].join('\n');
    f = await this.app.vault.create(this.freePath(cleanName(unlink(item.text)) || 'Item'), body);
    return f;
  }
  async openFile(f, cursorToEnd) {
    const ws = this.app.workspace;
    let leaf = null;
    ws.iterateAllLeaves(l => { if (!leaf && l.view && l.view.file === f) leaf = l; });
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.openFile(f); }
    ws.revealLeaf(leaf); ws.setActiveLeaf(leaf, { focus: true });
    if (cursorToEnd && leaf.view && leaf.view.editor) { const ed = leaf.view.editor; const n = ed.lineCount(); ed.setCursor({ line: n - 1, ch: ed.getLine(n - 1).length }); }
    return leaf;
  }
  async openPage(item) {
    const fresh = !this.pageOf(item);
    const f = await this.ensurePage(item);
    if (f) return this.openFile(f, fresh);
  }
  async writePage(item, fn) {
    const f = await this.ensurePage(item);
    if (!f) return;
    await this.app.fileManager.processFrontMatter(f, fm => fn(fm));
  }
  setSubs(item, subs) {
    const sorted = subs.slice().sort((a, b) => (a.due ? 0 : 1) - (b.due ? 0 : 1) || whenOf(a).localeCompare(whenOf(b)));
    return this.writePage(item, fm => { fm.subdeadlines = sorted.map(subString); });
  }
  /** Attach a ref to an item; primary puts it first (where the desk's cadre click goes). */
  attach(item, ref, primary) {
    return this.writePage(item, fm => {
      const list = asList(fm.attached).filter(r => this.sameRef(r, ref) === false);
      if (primary) list.unshift(ref); else list.push(ref);
      fm.attached = list;
    });
  }
  setAttached(item, list) { return this.writePage(item, fm => { fm.attached = list; }); }

  // ------------------------------------------------------------ refs: "desk:<CORE desk id>" or "[[a note or project]]"
  linkRef(f) { return `[[${f.path.replace(/\.md$/, '')}]]`; }
  linkpath(ref) { const m = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(String(ref).trim()); return m ? m[1] : null; }
  sameRef(a, b) {
    if (String(a).trim() === String(b).trim()) return true;
    const x = this.linkpath(a), y = this.linkpath(b);
    if (!x || !y) return false;
    const fx = this.app.metadataCache.getFirstLinkpathDest(x, ''), fy = this.app.metadataCache.getFirstLinkpathDest(y, '');
    return !!fx && fx === fy;
  }
  /** {kind: desk|project|note|missing, label, open()} */
  resolve(ref, from) {
    const s = String(ref || '').trim(), core = this.core();
    const dm = /^desk:(.+)$/.exec(s);
    if (dm) {
      const id = dm[1];
      if (!core) return { kind: 'missing', label: id, open: () => new Notice('corpus.o is not enabled, so desks can\'t open.') };
      return { kind: 'desk', label: core.deskName(id), open: () => core.openDeskId(id) };
    }
    const lp = this.linkpath(s) || s;
    const f = this.app.metadataCache.getFirstLinkpathDest(lp, from || '');
    if (!(f instanceof TFile)) return { kind: 'missing', label: lp.split('/').pop(), open: () => new Notice('Not found: ' + lp) };
    const p = core && core.projects ? core.projects().find(x => x.file === f) : null;
    if (p) return { kind: 'project', label: p.title || f.basename, open: () => core.openProject(f) };
    return { kind: 'note', label: f.basename, open: () => this.openFile(f) };
  }
  /** Everything an item can be attached to: CORE's articles and desks, its open projects, then any note. */
  choices() {
    const out = [], core = this.core();
    if (core) {
      for (const c of core.deskChoices()) out.push({ label: c.desk.startsWith('piece:') ? `Article · ${c.label}` : `Desk · ${c.label}`, ref: 'desk:' + c.desk });
      for (const p of (core.projects ? core.projects() : []).filter(p => p.status !== 'done')) out.push({ label: `Project · ${p.title}`, ref: this.linkRef(p.file) });
    }
    out.push({ label: 'A note…', note: true });
    return out;
  }
  pickAttachment(onRef) {
    new ChoiceSuggest(this.app, this.choices(), 'Attach to an article, desk, project or note', c => {
      if (c.note) new NoteSuggest(this.app, f => onRef(this.linkRef(f))).open();
      else onRef(c.ref);
    }).open();
  }
  /** A moved note or folder: keep attachments pointing at it. */
  async followRename(f, old) {
    if (f.path === this.listPath()) return;
    const core = this.core(), oldBare = old.replace(/\.md$/, ''), nowBare = f.path.replace(/\.md$/, '');
    const deskFolder = id => {
      if (!core) return null;
      const [k, a] = String(id).split(':'); if (!a) return null;
      const base = k === 'research' ? core.settings.researchFolder : (k === 'piece' || k === 'article') ? core.settings.piecesFolder : null;
      return base ? { k, path: normalizePath(base + '/' + a) } : null;
    };
    for (const page of this.pages()) {
      const list = asList(this.fm(page).attached);
      let changed = false;
      const next = list.map(r => {
        const lp = this.linkpath(r);
        if (lp && (lp === oldBare || lp === old)) { changed = true; return `[[${nowBare}]]`; }
        if (lp && lp.startsWith(oldBare + '/')) { changed = true; return `[[${nowBare}${lp.slice(oldBare.length)}]]`; }
        const dm = /^desk:(.+)$/.exec(r), d = dm && deskFolder(dm[1]);
        if (d && d.path === old && f instanceof TFolder) { changed = true; return `desk:${d.k}:${f.name}`; }
        return r;
      });
      if (changed) await this.app.fileManager.processFrontMatter(page, fm => { fm.attached = next; });
    }
  }

  // ------------------------------------------------------------ the view
  async open(focus) {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: VIEW, active: !!focus }); }
    if (focus) { ws.revealLeaf(leaf); ws.setActiveLeaf(leaf, { focus: true }); }
    return leaf;
  }

};

// ================================================================ what corpus.o (or anything else) calls: app.plugins.getPlugin('massline').api
function makeApi(P) {
    return {
      version: 1,
      file: () => P.file(),
      size: () => P.size(),
      /** Items as last read (synchronous). */
      items: () => P.items,
      /** Items read fresh from the file. */
      load: async () => (P.file() ? P.reload() : null),
      mutate: fn => P.mutate(fn),
      add: (text, due, time, cadre) => P.add(text, due, time, cadre),
      open: focus => P.open(focus),
      openPage: item => P.openPage(item),
      pageOf: item => P.pageOf(item),
      info: item => P.info(item),
      ensurePage: item => P.ensurePage(item),
      attach: (item, ref, primary) => P.attach(item, ref, primary),
      resolve: (ref, from) => P.resolve(ref, from),
      linkRef: f => P.linkRef(f),
      pickAttachment: onRef => P.pickAttachment(onRef),
      /** The item a piece of text names (live items first). */
      byText: text => { const k = String(text).toLowerCase(); return P.items.find(t => !t.done && t.text.toLowerCase() === k) || P.items.find(t => t.text.toLowerCase() === k) || null; },
      /** Where a click on the item should go: its first attachment, resolved; null if it has none. */
      primary: item => { const i = P.info(item); return i.attached.length ? P.resolve(i.attached[0], i.page ? i.page.path : '') : null; },
      on: (name, fn) => P.events.on(name, fn),
      off: (name, ref) => P.events.offref(ref),
      parseWhen, whenOf, parseList, toMarkdown,
    };
}

// ================================================================ pickers
class ChoiceSuggest extends FuzzySuggestModal {
  constructor(app, items, placeholder, onPick) { super(app); this.items = items; this.onPick = onPick; this.setPlaceholder(placeholder); }
  getItems() { return this.items; }
  getItemText(c) { return c.label; }
  onChooseItem(c) { this.onPick(c); }
}
class NoteSuggest extends FuzzySuggestModal {
  constructor(app, onPick) { super(app); this.onPick = onPick; this.setPlaceholder('Which note?'); }
  getItems() { return this.app.vault.getMarkdownFiles(); }
  getItemText(f) { return f.path; }
  onChooseItem(f) { this.onPick(f); }
}
class ItemSuggest extends FuzzySuggestModal {
  constructor(app, plugin, onPick) { super(app); this.plugin = plugin; this.onPick = onPick; this.setPlaceholder('Which Massline item?'); }
  getItems() { return this.plugin.items.filter(t => !t.done).sort((a, b) => (b.cadre ? 1 : 0) - (a.cadre ? 1 : 0) || byDate(a, b)); }
  getItemText(t) { return (t.cadre ? '● ' : '') + unlink(t.text) + (t.due ? `  (${whenOf(t)})` : ''); }
  onChooseItem(t) { this.onPick(t); }
}

// ================================================================ small DOM helpers
/** A date that turns into a text box on click: "nov 1 14:00", "tom 9am". */
function dateField(el, t, onSet, cls) {
  const lab = dueLabel(t);
  const span = el.createSpan({ cls: 'ml-due ' + (cls || '') + ' ' + lab.cls, text: t.due ? lab.text : '+ date' });
  span.title = t.due ? whenOf(t) + ' (click to change the date or time)' : 'Click to add a date, and a time if you want one';
  span.onclick = ev => {
    ev.stopPropagation();
    const input = createEl('input', { cls: 'ml-due-edit', type: 'text', attr: { placeholder: 'nov 1 14:00' } });
    input.value = whenOf(t);
    span.replaceWith(input);
    input.focus(); input.select();
    let closed = false;
    const commit = () => {
      if (closed) return; closed = true;
      const w = parseWhen(input.value);
      if (w === null) { new Notice('That date did not parse. Try dec 3, dec 3 14:00, or tom 9am.'); input.replaceWith(span); return; }
      if (w.due === (t.due || '') && w.time === (t.time || '')) { input.replaceWith(span); return; }
      onSet(w);
    };
    input.onkeydown = e => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') { closed = true; input.replaceWith(span); } };
    input.onblur = commit;
  };
  return span;
}
/** A text box with an echo of the date it reads. */
function dateEntry(row, placeholder) {
  const input = row.createEl('input', { type: 'text', cls: 'ml-date-in', attr: { placeholder: placeholder || 'nov 1 14:00', spellcheck: 'false', autocomplete: 'off' } });
  input.title = 'A date, optionally with a time: dec 3 14:00, tom 9am, 2026-12-03 2:30pm';
  const echo = row.createSpan({ cls: 'ml-echo' });
  input.addEventListener('input', () => {
    const raw = input.value;
    if (!raw.trim()) { echo.setText(''); echo.className = 'ml-echo'; return; }
    const w = parseWhen(raw);
    if (w === null) { echo.setText('not a date'); echo.className = 'ml-echo ml-bad'; return; }
    echo.setText(whenOf(w)); echo.className = 'ml-echo';
  });
  return { input, echo, reset: () => { input.value = ''; echo.setText(''); echo.className = 'ml-echo'; } };
}
/** The small line under an item: where it goes, its next sub-deadline, how many steps are done. */
function metaLine(plugin, el, t) {
  const i = plugin.info(t);
  if (!i.page) return;
  const parts = [];
  if (i.attached.length) {
    const r = plugin.resolve(i.attached[0], i.page.path);
    parts.push(m => { const a = m.createEl('a', { cls: 'ml-go' + (r.kind === 'missing' ? ' ml-missing' : ''), text: '→ ' + r.label }); a.title = 'Go there'; a.onclick = ev => { ev.stopPropagation(); r.open(); }; if (i.attached.length > 1) m.createSpan({ text: ` +${i.attached.length - 1}` }); });
  }
  const open = i.subs.filter(s => !s.done);
  const next = open.filter(s => s.due).sort((a, b) => whenOf(a).localeCompare(whenOf(b)))[0];
  if (next) parts.push(m => { const lab = dueLabel(next); m.createSpan({ cls: 'ml-sub-next ' + lab.cls, text: `next: ${lab.text} ${next.text}`.trim() }); });
  if (i.subs.length) parts.push(m => m.createSpan({ text: `${i.subs.length - open.length}/${i.subs.length} steps` }));
  if (!parts.length) return;
  const m = el.createDiv({ cls: 'ml-meta' });
  parts.forEach((p, k) => { if (k) m.createSpan({ cls: 'ml-dot', text: ' · ' }); p(m); });
}

// ================================================================ the Massline tab
class MasslineView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return VIEW; }
  getDisplayText() { return 'Massline'; }
  getIcon() { return 'list-checks'; }
  async onOpen() {
    const P = this.plugin, c = this.contentEl;
    c.empty(); c.addClass('ml-view');
    const root = c.createDiv({ cls: 'ml-root' });
    const head = root.createDiv({ cls: 'ml-masthead' });
    head.createEl('h1', { text: 'Massline' });
    const hr = head.createDiv({ cls: 'ml-head-r' });
    this.counter = hr.createSpan({ cls: 'ml-counter', text: 'Loading' });
    const back = hr.createEl('a', { cls: 'ml-desk-link', text: 'Desk' });
    back.onclick = () => { const core = P.core(); if (core) core.openDesk(); };
    this.backEl = back;

    const entry = root.createDiv({ cls: 'ml-entry' });
    const ti = entry.createEl('input', { type: 'text', cls: 'ml-task-in', attr: { placeholder: 'Add anything — a chapter, an email, a decade-long project', autocomplete: 'off', spellcheck: 'false' } });
    const de = dateEntry(entry);
    const addB = entry.createEl('button', { cls: 'ml-add', text: 'Add' });
    const add = async () => {
      const text = ti.value.trim(); if (!text) return;
      const w = parseWhen(de.input.value);
      if (w === null) { new Notice('That date did not parse. Try nov 1, 11/1 or 2026-11-01, with a time if you like: dec 3 14:00, tom 9am.'); return; }
      ti.value = ''; de.reset(); ti.focus();
      await P.add(text, w.due, w.time, false);
    };
    addB.onclick = add;
    ti.onkeydown = e => { if (e.key === 'Enter') add(); };
    de.input.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    this.taskIn = ti;

    const cols = root.createDiv({ cls: 'ml-columns' });
    const col = (title) => {
      const s = cols.createEl('section', { cls: 'ml-col' });
      const h = s.createDiv({ cls: 'ml-col-head' });
      h.createEl('h2', { text: title });
      return { count: h.createSpan({ cls: 'ml-slots' }), list: s.createEl('ul', { cls: 'ml-list' }), empty: s.createEl('p', { cls: 'ml-empty' }) };
    };
    this.cadre = col('Cadre'); this.cadre.empty.setText(`${P.size()} slots. Promote something with the circle on the left.`);
    this.mass = col('Massline'); this.mass.empty.setText('Nothing here yet. Add the first thing above.');

    this.fin = root.createEl('details', { cls: 'ml-finished' });
    this.finLabel = this.fin.createEl('summary').createSpan();
    this.finList = this.fin.createEl('ul', { cls: 'ml-list' });

    const foot = root.createDiv({ cls: 'ml-foot' });
    const mdB = foot.createEl('button', { cls: 'ml-linkish', text: 'Markdown' });
    const panel = root.createDiv({ cls: 'ml-panel' }); panel.hide();
    const area = panel.createEl('textarea', { cls: 'ml-md', attr: { spellcheck: 'false' } });
    const acts = panel.createDiv({ cls: 'ml-panel-acts' });
    const app = acts.createEl('button', { cls: 'ml-add', text: 'Append these' });
    const rep = acts.createEl('button', { cls: 'ml-add ml-secondary', text: 'Replace everything' });
    const cp = acts.createEl('button', { cls: 'ml-linkish', text: 'Copy' });
    panel.createEl('p', { cls: 'ml-hint', text: 'Append takes any lines you paste, including raw notes off your phone with no markdown at all. Replace rebuilds the whole list from what\'s in the box.' });
    mdB.onclick = () => {
      const show = !panel.isShown();
      panel.toggle(show); mdB.setText(show ? 'Hide markdown' : 'Markdown');
      if (show) { area.value = toMarkdown(P.items, P.size()); area.focus(); }
    };
    cp.onclick = () => navigator.clipboard.writeText(area.value).then(() => new Notice('Copied.'), () => area.select());
    app.onclick = async () => {
      const got = parseList(area.value, true);
      if (!got.length) return new Notice('Nothing to append.');
      await P.mutate(ts => { got.forEach((t, k) => { t.id = 1e6 + ts.length + k; ts.push(t); }); });
      area.value = ''; panel.hide(); mdB.setText('Markdown');
      new Notice(`Added ${got.length} item${got.length === 1 ? '' : 's'}.`);
    };
    rep.onclick = async () => {
      const got = parseList(area.value, false);
      if (!got.length) return new Notice('No task lines found in that text.');
      await P.mutate(ts => { ts.length = 0; ts.push(...got); });
      const over = P.liveCadre() - P.size();
      new Notice(`Replaced with ${got.length} items` + (over > 0 ? ` — the cadre is over by ${over}.` : '.'));
    };

    this.registerEvent(P.events.on('changed', () => this.render()));
    if (!P.loaded) await P.reload(); else this.render();
    window.setTimeout(() => ti.focus(), 50);
  }
  render() {
    const P = this.plugin;
    if (!this.cadre) return;
    this.backEl.toggle(!!P.core());
    if (!P.file()) this.counter.setText(`${P.settings.masslineFile} is made when you add the first item`);
    const live = P.items.filter(t => !t.done);
    const cadre = live.filter(t => t.cadre).sort(byDate);
    const mass = live.filter(t => !t.cadre).sort(byDate);
    const fin = P.items.filter(t => t.done).sort(byDone);
    for (const [box, list] of [[this.cadre, cadre], [this.mass, mass]]) {
      box.list.empty();
      list.forEach(t => this.row(box.list, t));
      box.empty.toggle(!list.length);
    }
    this.cadre.count.setText(`${cadre.length} of ${P.size()}`);
    this.cadre.count.toggleClass('ml-full', cadre.length >= P.size());
    this.mass.count.setText(mass.length + (mass.length === 1 ? ' item' : ' items'));
    this.finList.empty();
    fin.forEach(t => this.doneRow(this.finList, t));
    this.fin.toggle(!!fin.length);
    this.finLabel.setText('Finished — ' + fin.length);
    const over = live.filter(t => daysOut(t.due) < 0).length;
    if (P.file()) this.counter.setText(live.length + ' live' + (over ? ' · ' + over + ' overdue' : ''));
  }
  row(ul, t) {
    const P = this.plugin;
    const li = ul.createEl('li', { cls: 'ml-row' + (daysOut(t.due) < 0 ? ' ml-overdue' : '') });
    const mark = li.createEl('button', { cls: 'ml-mark' + (t.cadre ? ' ml-on' : ''), attr: { 'aria-label': t.cadre ? 'Send back to the massline' : 'Promote to cadre' } });
    mark.title = mark.getAttr('aria-label');
    mark.onclick = () => P.toggleCadre(t);
    const body = li.createDiv({ cls: 'ml-body' });
    const tx = body.createSpan({ cls: 'ml-text', text: unlink(t.text) });
    tx.title = P.pageOf(t) ? 'Open its page' : 'Open its page (made on first open)';
    tx.onclick = () => P.openPage(t);
    metaLine(P, body, t);
    dateField(li, t, w => P.setWhen(t, w));
    li.createEl('button', { cls: 'ml-act ml-done-btn', text: 'Done' }).onclick = () => P.finish(t);
    li.createEl('button', { cls: 'ml-act', text: 'Drop' }).onclick = () => P.drop(t);
  }
  doneRow(ul, t) {
    const P = this.plugin;
    const li = ul.createEl('li', { cls: 'ml-row' });
    li.createSpan({ cls: 'ml-pad' });
    const body = li.createDiv({ cls: 'ml-body' });
    const tx = body.createSpan({ cls: 'ml-text', text: unlink(t.text) });
    if (P.pageOf(t)) { tx.addClass('ml-has-page'); tx.onclick = () => P.openPage(t); tx.title = 'Open its page'; }
    li.createSpan({ cls: 'ml-due', text: shortDate(t.done) });
    li.createEl('button', { cls: 'ml-act', text: 'Undo' }).onclick = () => P.unfinish(t);
  }
}

// ================================================================ the control strip at the top of an item's page
class Strip extends MarkdownRenderChild {
  constructor(el, plugin, path) { super(el); this.plugin = plugin; this.path = path; }
  onload() {
    // keep clicks and typing inside the strip from reaching the editor underneath (live preview)
    for (const ev of ['mousedown', 'mouseup', 'click', 'keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'paste', 'cut', 'copy'])
      this.containerEl.addEventListener(ev, e => e.stopPropagation());
    this.registerEvent(this.plugin.events.on('changed', () => this.draw()));
    this.draw();
  }
  draw() {
    const P = this.plugin, el = this.containerEl;
    const active = activeDocument.activeElement;
    if (active && el.contains(active) && active.hasClass('ml-keep') && active.value) return;   // don't wipe what's being typed
    el.empty();
    const root = el.createDiv({ cls: 'ml-strip' });
    const f = this.plugin.app.vault.getAbstractFileByPath(this.path);
    const pid = String(P.fm(f).massline || '');
    if (!P.loaded) { root.createDiv({ cls: 'ml-strip-note', text: 'Loading the Massline…' }); return; }
    if (!pid) { root.createDiv({ cls: 'ml-strip-note', text: 'This page has no massline id in its properties, so it isn\'t tied to an item.' }); return; }
    const t = P.items.find(x => x.pid === pid);

    // ---- title, cadre, date, done
    const top = root.createDiv({ cls: 'ml-strip-top' });
    if (t && !t.done) {
      const mark = top.createEl('button', { cls: 'ml-mark ml-mark-big' + (t.cadre ? ' ml-on' : ''), attr: { 'aria-label': t.cadre ? 'Send back to the massline' : 'Promote to cadre' } });
      mark.title = mark.getAttr('aria-label');
      mark.onclick = () => P.toggleCadre(t);
    }
    const title = top.createEl('input', { cls: 'ml-title ml-keep', type: 'text', attr: { spellcheck: 'false' } });
    title.value = t ? t.text : (f ? f.basename : '');
    title.disabled = !t;
    if (t) {
      const commit = () => { if (title.value.trim() && title.value.trim() !== t.text) P.retitle(t, title.value); };
      title.onkeydown = e => { if (e.key === 'Enter') { title.blur(); } else if (e.key === 'Escape') { title.value = t.text; title.blur(); } };
      title.onblur = commit;
    }
    const state = root.createDiv({ cls: 'ml-strip-state' });
    if (!t) {
      state.createSpan({ cls: 'ml-tag ml-tag-gone', text: 'Not on the Massline' });
      const b = state.createEl('a', { cls: 'ml-linkish', text: 'Put it back on the Massline' });
      b.onclick = () => P.mutate(ts => { ts.push({ id: 1e6 + ts.length, pid, text: f ? f.basename : 'Item', due: '', time: '', cadre: false, done: '' }); });
    } else if (t.done) {
      state.createSpan({ cls: 'ml-tag', text: `Finished ${shortDate(t.done)}` });
      state.createEl('a', { cls: 'ml-linkish', text: 'Undo' }).onclick = () => P.unfinish(t);
    } else {
      state.createSpan({ cls: 'ml-tag' + (t.cadre ? ' ml-tag-cadre' : ''), text: t.cadre ? 'Cadre' : 'Massline' });
      dateField(state, t, w => P.setWhen(t, w), 'ml-strip-due');
      state.createEl('button', { cls: 'ml-strip-btn', text: 'Done' }).onclick = () => P.finish(t);
    }
    state.createEl('a', { cls: 'ml-linkish ml-right', text: 'Open the Massline' }).onclick = () => P.open(true);
    const item = t || { pid, text: f ? f.basename : '' };
    const info = P.info(item);

    // ---- attached
    const att = root.createDiv({ cls: 'ml-strip-sec' });
    att.createDiv({ cls: 'ml-strip-h', text: 'Attached' });
    const chips = att.createDiv({ cls: 'ml-chips' });
    info.attached.forEach((ref, k) => {
      const r = P.resolve(ref, this.path);
      const chip = chips.createDiv({ cls: 'ml-chip' + (k === 0 ? ' ml-chip-primary' : '') + (r.kind === 'missing' ? ' ml-missing' : '') });
      const star = chip.createSpan({ cls: 'ml-star', text: k === 0 ? '★' : '☆' });
      star.title = k === 0 ? 'Where the cadre click on the desk goes' : 'Make this where the cadre click on the desk goes';
      if (k) star.onclick = () => P.setAttached(item, [ref, ...info.attached.filter((x, j) => j !== k)]);
      chip.createSpan({ cls: 'ml-chip-kind', text: { desk: 'desk', project: 'project', note: 'note', missing: 'missing' }[r.kind] || r.kind });
      const lab = chip.createEl('a', { cls: 'ml-chip-label', text: r.label });
      lab.onclick = () => r.open();
      const x = chip.createSpan({ cls: 'ml-chip-x', text: '×' }); x.title = 'Detach';
      x.onclick = () => P.setAttached(item, info.attached.filter((y, j) => j !== k));
    });
    const plus = chips.createEl('a', { cls: 'ml-linkish ml-attach', text: info.attached.length ? '+ attach' : '+ attach to an article, desk, project or note' });
    plus.onclick = () => P.pickAttachment(ref => P.attach(item, ref, false));

    // ---- sub-deadlines
    const sec = root.createDiv({ cls: 'ml-strip-sec' });
    sec.createDiv({ cls: 'ml-strip-h', text: 'Sub-deadlines' });
    const ul = sec.createEl('ul', { cls: 'ml-subs' });
    const subs = info.subs;
    subs.forEach((s, k) => {
      const li = ul.createEl('li', { cls: 'ml-sub' + (s.done ? ' ml-sub-done' : '') + (!s.done && daysOut(s.due) < 0 ? ' ml-overdue' : '') });
      const cb = li.createEl('input', { type: 'checkbox' }); cb.checked = s.done;
      cb.onchange = () => { const n = subs.slice(); n[k] = Object.assign({}, s, { done: cb.checked }); P.setSubs(item, n); };
      const tx = li.createEl('input', { type: 'text', cls: 'ml-sub-text' }); tx.value = s.text;
      const commit = () => { if (tx.value.trim() !== s.text) { const n = subs.slice(); n[k] = Object.assign({}, s, { text: tx.value.trim() }); P.setSubs(item, n); } };
      tx.onkeydown = e => { if (e.key === 'Enter') tx.blur(); else if (e.key === 'Escape') { tx.value = s.text; tx.blur(); } };
      tx.onblur = commit;
      dateField(li, s, w => { const n = subs.slice(); n[k] = Object.assign({}, s, { due: w.due, time: w.due ? w.time : '' }); P.setSubs(item, n); });
      const x = li.createSpan({ cls: 'ml-chip-x', text: '×' }); x.title = 'Remove';
      x.onclick = () => P.setSubs(item, subs.filter((y, j) => j !== k));
    });
    const addRow = sec.createDiv({ cls: 'ml-sub-add' });
    const ti = addRow.createEl('input', { type: 'text', cls: 'ml-sub-text ml-keep', attr: { placeholder: 'A step, with its own date: outline to the editors' } });
    const de = dateEntry(addRow, 'dec 10');
    de.input.addClass('ml-keep');
    const b = addRow.createEl('button', { cls: 'ml-strip-btn', text: 'Add' });
    const go = () => {
      const text = ti.value.trim(); if (!text) return;
      const w = parseWhen(de.input.value);
      if (w === null) return new Notice('That date did not parse. Try dec 10, or dec 10 14:00.');
      ti.value = ''; de.reset();
      P.setSubs(item, [...subs, { done: false, due: w.due, time: w.time, text }]);
    };
    b.onclick = go;
    ti.onkeydown = e => { if (e.key === 'Enter') go(); };
    de.input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    root.createDiv({ cls: 'ml-strip-foot', text: 'Notes go below.' });
  }
}

// ================================================================ settings
class MasslineSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const c = this.containerEl, P = this.plugin; c.empty();
    const text = (key, name, desc) => new Setting(c).setName(name).setDesc(desc).addText(t => t.setValue(String(P.settings[key])).onChange(async v => { P.settings[key] = v.trim(); await P.saveSettings(); }));
    text('masslineFile', 'Massline file', 'The list itself.');
    text('pagesFolder', 'Item pages folder', 'Where each item\'s page is made the first time you open it.');
    new Setting(c).setName('Cadre size').setDesc('How many items the cadre holds.').addText(t => t.setValue(String(P.settings.cadreSize)).onChange(async v => { const n = parseInt(v, 10); if (n > 0) { P.settings.cadreSize = n; await P.saveSettings(); } }));
    new Setting(c).setName('Hide properties on item pages').setDesc('The control strip shows the attachments and sub-deadlines, so the properties block above it is hidden. Turn off to see and edit the raw properties.')
      .addToggle(t => t.setValue(!!P.settings.hideProps).onChange(async v => { P.settings.hideProps = v; await P.saveSettings(); }));
  }
}
