/* CRDC Admin — Requests & quotations
   Commission, custom-material, collaboration, fellowship, research and
   general enquiries. Staff review each request and build a quotation by
   hand (materials, labour, research time, quantity, complexity, delivery…).
   Nothing is priced automatically. Sending emails the client, who accepts
   and pays the deposit / balance from their account. */
import { $, $$, esc, money, fmtDate, statusBadge, statusLabel, toast, showError, confirmDialog } from '../components.js';
import { must, invoke } from '../database.js';
import { ctx, area } from './shell.js';
import { table, panel, signedUrlSafe } from './ui.js';

const KINDS = [['', 'All'], ['commission', 'Commissions'], ['material', 'Materials'], ['collaboration', 'Collaborations'], ['fellowship', 'Fellowship'], ['research_submission', 'Research submissions'], ['artwork_enquiry', 'Artwork enquiries'], ['enquiry', 'Enquiries']];
const STATUSES = ['new', 'reviewing', 'quoted', 'accepted', 'in_progress', 'completed', 'declined', 'closed'];
const LINE_CATS = ['Materials', 'Labour', 'Research & development', 'Testing', 'Complexity', 'Framing / finishing', 'Packing & delivery', 'Installation', 'Travel', 'Other'];
let rows = []; const filter = { kind: '', status: 'open', q: '' };

async function load() {
  let q = ctx.db.from('requests').select('*, quotes(id,number,status,total_paise)').order('created_at', { ascending: false }).limit(300);
  if (filter.kind) q = q.eq('kind', filter.kind);
  if (filter.status === 'open') q = q.in('status', ['new', 'reviewing', 'quoted', 'accepted', 'in_progress']); else if (filter.status) q = q.eq('status', filter.status);
  rows = must(await q);
}
function draw() {
  const f = rows.filter((r) => !filter.q || `${r.code} ${r.name} ${r.email} ${r.subject}`.toLowerCase().includes(filter.q));
  $('[data-list]').innerHTML = table([
    { label: 'Received', html: (r) => `<button class="link strong" data-open="${r.id}">${esc(fmtDate(r.created_at, { dateStyle: 'medium' }))}</button><div class="small muted">${esc(r.code)}</div>` },
    { label: 'Type', html: (r) => esc(statusLabel(r.kind)) },
    { label: 'Subject', html: (r) => esc(r.subject || '') },
    { label: 'From', html: (r) => `${esc(r.name)}<div class="small muted">${esc(r.email)}</div>` },
    { label: 'Quote', html: (r) => (r.quotes || []).map((q) => `${esc(q.number)} ${statusBadge(q.status)}`).join('<br>') || '—' },
    { label: 'Status', html: (r) => statusBadge(r.status) },
  ], f, { empty: 'No requests in this view.' });
}

const lineRow = (i = {}) => `<tr class="qline"><td><input class="ql-label" value="${esc(i.label || '')}" placeholder="Description" required></td>
  <td><select class="ql-cat">${LINE_CATS.map((c) => `<option ${c === i.category ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
  <td><input class="ql-qty" type="number" min="0" step="any" value="${esc(i.qty ?? 1)}"></td>
  <td><input class="ql-rate" type="number" min="0" step="0.01" value="${i.rate_paise != null ? i.rate_paise / 100 : i.amount_paise != null ? i.amount_paise / 100 : ''}" placeholder="₹"></td>
  <td class="right ql-amt"></td><td><button type="button" class="link small" data-ql-rm>×</button></td></tr>`;

function quoteEditor(q) {
  return `<div class="quote-builder" data-qb="${q.id || ''}">
    <div class="flex between"><h3 class="mb-0">${q.id ? `Quotation ${esc(q.number)} ${statusBadge(q.status)}` : 'New quotation'}</h3></div>
    <div class="field mt-1"><label>Title</label><input data-q-title value="${esc(q.title || '')}" placeholder="e.g. Marble relief, 24 × 36 in"></div>
    <table class="data small mt-1 qtable"><thead><tr><th>Item</th><th>Category</th><th>Qty / hrs</th><th>Rate (₹)</th><th class="right">Amount</th><th></th></tr></thead>
      <tbody>${(q.items?.length ? q.items : [{ category: 'Materials' }, { category: 'Labour' }, { category: 'Research & development' }, { category: 'Packing & delivery' }]).map(lineRow).join('')}</tbody></table>
    <button type="button" class="link small" data-ql-add>+ Add line</button>
    <div class="form-grid mt-1">
      <div class="field"><label>Discount (₹)</label><input type="number" min="0" step="0.01" data-q-disc value="${q.discount_paise ? q.discount_paise / 100 : ''}"></div>
      <div class="field"><label>Deposit to begin (%)</label><input type="number" min="0" max="100" step="1" data-q-dep value="${q.total_paise && q.deposit_paise ? Math.round(q.deposit_paise / q.total_paise * 100) : 50}"></div>
      <div class="field"><label>Valid until</label><input type="date" data-q-valid value="${esc(q.valid_until || new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10))}"></div>
      <div class="field full"><label>Message to the client</label><textarea rows="3" data-q-msg>${esc(q.message || '')}</textarea></div>
    </div>
    <div class="summary mt-1"><div class="summary-row"><span>Subtotal</span><span data-q-sub></span></div><div class="summary-row"><span>Discount</span><span data-q-dsc></span></div>
      <div class="summary-row total"><span>Total</span><span data-q-tot></span></div><div class="summary-row"><span>Deposit</span><span data-q-dpt></span></div></div>
  </div>`;
}
function calc(box) {
  let sub = 0;
  $$('.qline', box).forEach((tr) => { const a = Math.round((Number($('.ql-qty', tr).value) || 0) * (Number($('.ql-rate', tr).value) || 0) * 100); $('.ql-amt', tr).textContent = money(a); sub += a; });
  const disc = Math.round((Number($('[data-q-disc]', box).value) || 0) * 100); const tot = Math.max(sub - disc, 0);
  const dep = Math.round(tot * Math.min(100, Math.max(0, Number($('[data-q-dep]', box).value) || 0)) / 100);
  $('[data-q-sub]', box).textContent = money(sub); $('[data-q-dsc]', box).textContent = disc ? '− ' + money(disc) : '—'; $('[data-q-tot]', box).textContent = money(tot); $('[data-q-dpt]', box).textContent = dep ? money(dep) : 'Full payment';
  return { sub, disc, tot, dep };
}
function readQuote(box) {
  const items = $$('.qline', box).map((tr) => { const qty = Number($('.ql-qty', tr).value) || 0; const rate = Math.round((Number($('.ql-rate', tr).value) || 0) * 100); return { label: $('.ql-label', tr).value.trim(), category: $('.ql-cat', tr).value, qty, rate_paise: rate, amount_paise: Math.round(qty * rate) }; }).filter((i) => i.label && i.amount_paise > 0);
  const { disc, dep } = calc(box);
  return { title: $('[data-q-title]', box).value.trim(), items, discount_paise: disc, deposit_paise: dep, valid_until: $('[data-q-valid]', box).value || null, message: $('[data-q-msg]', box).value.trim() };
}

async function open(id) {
  const r = must(await ctx.db.from('requests').select('*').eq('id', id).single());
  const quotes = must(await ctx.db.from('quotes').select('*').eq('request_id', id).order('created_at'));
  const editable = quotes.find((q) => q.status === 'draft');
  const canQuote = ctx.can('pricing') && ['commission', 'material', 'collaboration', 'artwork_enquiry', 'enquiry'].includes(r.kind);
  const d = panel({
    title: `${statusLabel(r.kind)} — ${r.code}`,
    body: `<dl class="specs small"><dt>From</dt><dd>${esc(r.name)} · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.phone ? ' · ' + esc(r.phone) : ''}${r.user_id ? ' · has account' : ''}</dd>
      <dt>Received</dt><dd>${esc(fmtDate(r.created_at, { dateStyle: 'medium', timeStyle: 'short' }))}</dd><dt>Subject</dt><dd>${esc(r.subject || '')}</dd>
      ${Object.entries(r.data || {}).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `<dt>${esc(statusLabel(k))}</dt><dd>${k === 'colour' ? `<span class="swatch-dot" style="background:${esc(v)}"></span> ` : ''}${esc(Array.isArray(v) ? v.join(', ') : v)}</dd>`).join('')}
      ${(r.attachments || []).length ? `<dt>Files</dt><dd>${r.attachments.map((a) => `<button type="button" class="link" data-file="${esc(a.path)}">${esc(a.name)}</button>`).join(', ')}</dd>` : ''}</dl>
      <div class="form-grid mt-1"><div class="field"><label>Status</label><select data-r-status>${STATUSES.map((s) => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${statusLabel(s)}</option>`).join('')}</select></div>
        <div class="field full"><label>Internal notes</label><textarea rows="3" data-r-notes>${esc(r.admin_notes || '')}</textarea></div></div>
      ${quotes.filter((q) => q.status !== 'draft').map((q) => `<div class="quote"><strong>${esc(q.number)}</strong> ${statusBadge(q.status)} · ${money(q.total_paise)}${q.deposit_paise ? ` (deposit ${money(q.deposit_paise)})` : ''} · sent ${esc(q.sent_at ? fmtDate(q.sent_at, { dateStyle: 'medium' }) : '—')}
        ${['sent'].includes(q.status) ? `<button type="button" class="link small" data-q-cancel="${q.id}">Withdraw</button>` : ''}</div>`).join('')}
      ${canQuote ? `<hr class="matra">${editable ? quoteEditor(editable) : quotes.some((q) => ['sent', 'accepted', 'deposit_paid'].includes(q.status)) ? '<button type="button" class="btn small ghost" data-new-quote>Create a revised quotation</button>' : quoteEditor({})}` : ''}`,
    saveLabel: 'Save',
    extra: canQuote ? '<button type="button" class="btn small ghost" data-save-draft>Save quote draft</button><button type="button" class="btn small gold" data-send>Send quotation</button>' : '',
    onSave: async (dd) => {
      must(await ctx.db.from('requests').update({ status: $('[data-r-status]', dd).value, admin_notes: $('[data-r-notes]', dd).value }).eq('id', r.id));
      toast('Request updated.', 'success'); await load(); draw();
    },
  });
  const qb = () => $('.quote-builder', d);
  if (qb()) calc(qb());
  d.addEventListener('input', () => { if (qb()) calc(qb()); });
  const saveQuote = async (send) => {
    const box = qb(); if (!box) return;
    const v = readQuote(box);
    if (!v.items.length) throw new Error('Add at least one priced line');
    const row = { ...v, request_id: r.id, user_id: r.user_id, currency: 'INR' };
    let qid = box.dataset.qb;
    if (qid) must(await ctx.db.from('quotes').update(row).eq('id', qid));
    else { qid = must(await ctx.db.from('quotes').insert({ ...row, status: 'draft' }).select('id').single()).id; box.dataset.qb = qid; }
    if (send) {
      if (!(await confirmDialog('Send this quotation?', `It will be emailed to ${r.email}. The client can then accept it and pay online.`, 'Send'))) return;
      must(await ctx.db.from('quotes').update({ status: 'sent' }).eq('id', qid));
      must(await ctx.db.from('requests').update({ status: 'quoted' }).eq('id', r.id));
      await invoke('notify', { type: 'quote', id: qid });
      toast('Quotation sent.', 'success'); d.close(); d.remove(); await load(); draw();
    } else toast('Draft saved.', 'success');
  };
  d.addEventListener('click', async (e) => {
    try {
      const f = e.target.closest('[data-file]'); if (f) { const u = await signedUrlSafe(f.dataset.file); if (u) window.open(u, '_blank', 'noopener'); }
      if (e.target.closest('[data-ql-add]')) { $('tbody', qb()).insertAdjacentHTML('beforeend', lineRow({ category: 'Other' })); calc(qb()); }
      if (e.target.closest('[data-ql-rm]')) { e.target.closest('tr').remove(); calc(qb()); }
      if (e.target.closest('[data-new-quote]')) { e.target.closest('[data-new-quote]').outerHTML = quoteEditor({}); calc(qb()); }
      if (e.target.closest('[data-save-draft]')) await saveQuote(false);
      if (e.target.closest('[data-send]')) await saveQuote(true);
      const qc = e.target.closest('[data-q-cancel]');
      if (qc && await confirmDialog('Withdraw quotation?', 'The client will no longer be able to accept it.', 'Withdraw')) { must(await ctx.db.from('quotes').update({ status: 'cancelled' }).eq('id', qc.dataset.qCancel)); toast('Withdrawn.'); d.close(); d.remove(); open(r.id); }
    } catch (err) { showError(err, $('[data-sp-status]', d)); }
  });
}

export async function render() {
  area().innerHTML = `<div class="filters">${KINDS.map(([k, l]) => `<button class="chip ${k === filter.kind ? 'is-active' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="flex between"><select data-s><option value="open">Open</option>${STATUSES.map((s) => `<option value="${s}">${statusLabel(s)}</option>`).join('')}<option value="">All</option></select>
    <input type="search" class="search-input" placeholder="Search" data-q></div><div data-list class="mt-1"></div>`;
  await load(); draw();
  area().addEventListener('click', async (e) => {
    const k = e.target.closest('[data-k]'); if (k) { filter.kind = k.dataset.k; $$('[data-k]').forEach((x) => x.classList.toggle('is-active', x === k)); await load(); draw(); }
    const o = e.target.closest('[data-open]'); if (o) open(o.dataset.open);
  });
  $('[data-s]').onchange = async (e) => { filter.status = e.target.value; await load(); draw(); };
  $('[data-q]').oninput = (e) => { filter.q = e.target.value.trim().toLowerCase(); draw(); };
}
