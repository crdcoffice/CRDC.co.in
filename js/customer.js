/* ==========================================================================
   CRDC — Customer account
   Dashboard, bookings (reschedule / cancel), artwork orders and tracking,
   commission & material requests with quotations, profile, documents,
   payment history and printable invoices.
   Every query is limited to the signed-in customer by Row Level Security.
   ========================================================================== */
import { $, $$, esc, url, qs, money, fmtDate, fmtDateTime, fmtTime, userTimeZone, statusBadge, statusLabel, notice, showError, setBusy, validate, confirmDialog, dialog, toast, configNotice, fileDrop, icon } from './components.js';
import { supabase, must, invoke, availableDates, availableSlots, uploadFiles, signedUrl, bookingSettings } from './database.js';
import { isConfigured, CONFIG } from './config.js';
import { requireUser, currentProfile, signOut } from './session.js';
import { pay } from './payment.js';

const view = () => $('[data-view]');
let db; let user; let profile; let tz;

const NAV = [
  ['customer-dashboard', 'dashboard.html', 'Overview'], ['customer-bookings', 'bookings.html', 'Bookings'], ['customer-orders', 'orders.html', 'Orders'],
  ['customer-requests', 'requests.html', 'Commissions & quotes'], ['customer-profile', 'profile.html', 'Profile & documents'],
];
function layout(page, title, inner) {
  view().innerHTML = `<section class="portal-wrap is-ivory"><div class="wrap portal-grid">
    <aside class="portal-nav"><p class="eyebrow">My CRDC</p><p class="portal-name">${esc(profile?.full_name || user?.email || '')}</p>
      <nav>${NAV.map(([p, h, l]) => `<a href="${url('customer/' + h)}" ${p === page ? 'aria-current="page"' : ''}>${esc(l)}</a>`).join('')}
      ${profile && profile.role !== 'customer' ? `<a href="${url('admin/dashboard.html')}">Administration</a>` : ''}
      <button class="link" data-signout>Sign out</button></nav></aside>
    <div class="portal-main"><h1>${esc(title)}</h1><div data-portal>${inner}</div></div>
  </div></section>`;
  $('[data-signout]').onclick = () => signOut();
}
const empty = (t, link) => `<div class="empty">${esc(t)}${link ? `<p class="mt-1 small" style="font-style:normal">${link}</p>` : ''}</div>`;
const pane = () => $('[data-portal]');

/* ------------------------------------------------------------ overview -- */
async function dashboard() {
  layout('customer-dashboard', `Welcome${profile?.full_name ? ', ' + profile.full_name.split(' ')[0] : ''}.`, '<p class="muted">Loading…</p>');
  db.rpc('claim_requests').then(() => {}); // attach earlier submissions made with this email
  const now = new Date().toISOString();
  const [bk, ord, req, notes, pays, regs] = await Promise.all([
    db.from('bookings').select('*').in('status', ['confirmed', 'pending_approval']).gte('starts_at', now).order('starts_at').limit(3),
    db.from('orders').select('id,code,status,total_paise,created_at').neq('status', 'expired').order('created_at', { ascending: false }).limit(3),
    db.from('requests').select('id,code,kind,status,subject').order('created_at', { ascending: false }).limit(3),
    db.from('notifications').select('*').order('created_at', { ascending: false }).limit(8),
    db.from('payments').select('*, invoices(id, number)').eq('status', 'paid').order('paid_at', { ascending: false }).limit(20),
    db.from('course_registrations').select('code,status,courses(title,starts_on,schedule)').order('created_at', { ascending: false }),
  ]);
  const unread = (notes.data || []).filter((n) => !n.read_at);
  pane().innerHTML = `
    <div class="tiles">
      <a class="stat" href="${url('customer/bookings.html')}"><span>Upcoming sessions</span><strong>${bk.data?.length ?? 0}</strong></a>
      <a class="stat" href="${url('customer/orders.html')}"><span>Orders</span><strong>${ord.data?.length ?? 0}</strong></a>
      <a class="stat" href="${url('customer/requests.html')}"><span>Requests</span><strong>${req.data?.length ?? 0}</strong></a>
      <div class="stat"><span>Notifications</span><strong>${unread.length}</strong></div>
    </div>
    <div class="split top mt-3">
      <div><h2 class="h3">Next sessions</h2>${(bk.data || []).length ? bk.data.map((b) => `<div class="row-item"><div><strong>${esc(b.service_title)}</strong><div class="small muted">${esc(fmtDateTime(b.starts_at, tz))}</div></div>${statusBadge(b.status)}</div>`).join('') : empty('No upcoming sessions.', `<a href="${url('booking.html')}">Book a consultation</a>`)}
        ${(regs.data || []).length ? `<h2 class="h3 mt-2">Courses</h2>${regs.data.map((r) => `<div class="row-item"><div><strong>${esc(r.courses?.title)}</strong><div class="small muted">${esc(r.courses?.starts_on ? fmtDate(r.courses.starts_on) : r.courses?.schedule || '')} · ${esc(r.code)}</div></div>${statusBadge(r.status)}</div>`).join('')}` : ''}</div>
      <div><h2 class="h3">Notifications</h2>${(notes.data || []).length ? `<ul class="notes">${notes.data.map((n) => `<li class="${n.read_at ? '' : 'unread'}"><a href="${esc(url(n.link || 'customer/dashboard.html'))}" data-note="${n.id}"><strong>${esc(n.title)}</strong><span>${esc(n.body || '')}</span><time>${esc(fmtDate(n.created_at, { dateStyle: 'medium' }))}</time></a></li>`).join('')}</ul>
        ${unread.length ? '<button class="link small mt-1" data-read-all>Mark all as read</button>' : ''}` : empty('Nothing new.')}</div>
    </div>
    <h2 class="h3 mt-3">Payment history</h2>
    ${(pays.data || []).length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>For</th><th>Amount</th><th>Invoice</th></tr></thead><tbody>
      ${pays.data.map((p) => `<tr><td>${esc(fmtDate(p.paid_at || p.created_at, { dateStyle: 'medium' }))}</td><td>${esc(statusLabel(p.purpose))}${p.part ? ' · ' + esc(p.part) : ''}</td><td>${money(p.amount_paise, p.currency)}</td>
        <td>${p.invoices?.[0] || p.invoices?.id ? `<a href="${url('customer/invoice.html?id=' + (p.invoices.id || p.invoices[0].id))}">${esc(p.invoices.number || p.invoices[0].number)}</a>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : empty('No payments yet.')}`;
  view().addEventListener('click', async (e) => {
    if (e.target.closest('[data-read-all]')) { await db.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null); dashboard(); }
    const n = e.target.closest('[data-note]'); if (n) await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.dataset.note);
  });
}

/* ------------------------------------------------------------ bookings -- */
async function bookings() {
  layout('customer-bookings', 'Bookings', '<p class="muted">Loading…</p>');
  const [cfg, res] = await Promise.all([bookingSettings(), db.from('bookings').select('*').neq('status', 'expired').order('starts_at', { ascending: false })]);
  const rows = must(res);
  const now = Date.now();
  const card = (b) => {
    const future = new Date(b.starts_at).getTime() > now;
    const canChange = future && ['confirmed', 'pending_approval'].includes(b.status);
    const resOK = canChange && new Date(b.starts_at).getTime() - now > cfg.reschedule_hours * 36e5;
    const canOK = canChange && new Date(b.starts_at).getTime() - now > cfg.cancel_hours * 36e5;
    return `<article class="booking-card">
      <div class="flex between"><div><p class="eyebrow mb-0">${esc(b.code)}</p><h3>${esc(b.service_title)}</h3></div><div class="flex">${statusBadge(b.status)}${b.payment_status !== 'paid' ? statusBadge(b.payment_status) : ''}</div></div>
      <dl class="specs small"><dt>When</dt><dd>${esc(fmtDateTime(b.starts_at, tz))} <span class="muted">(${esc(tz)})</span></dd>
        <dt>Mode</dt><dd>${b.mode === 'online' ? 'Online' : 'In person'}${b.meeting_link && b.status === 'confirmed' ? ` · <a href="${esc(b.meeting_link)}" target="_blank" rel="noopener">Join link</a>` : b.mode === 'online' && b.status === 'confirmed' ? ' · link will be emailed before the session' : ''}</dd>
        <dt>Paid</dt><dd>${money(b.amount_paise, b.currency)}</dd>
        ${b.rescheduled_from ? `<dt>Rescheduled</dt><dd>from ${esc(fmtDateTime(b.rescheduled_from, tz))}</dd>` : ''}
        ${b.cancel_reason ? `<dt>Cancelled</dt><dd>${esc(b.cancel_reason)}</dd>` : ''}</dl>
      ${canChange ? `<div class="flex mt-1">
        <button class="btn small ghost" data-resched="${b.id}" ${resOK ? '' : `disabled title="Rescheduling closes ${cfg.reschedule_hours} hours before the session"`}>Reschedule</button>
        <button class="btn small ghost" data-cancel="${b.id}" ${canOK ? '' : `disabled title="Cancellation closes ${cfg.cancel_hours} hours before the session"`}>Cancel</button>
        ${!resOK || !canOK ? `<span class="small muted">Changes within ${cfg.cancel_hours} h of the session: please <a href="${url('contact.html')}">contact us</a>.</span>` : ''}</div>` : ''}
    </article>`;
  };
  const up = rows.filter((b) => new Date(b.starts_at).getTime() > now && !['cancelled', 'rejected'].includes(b.status));
  const past = rows.filter((b) => !up.includes(b));
  pane().innerHTML = `<div class="flex between"><p class="muted mb-0">Times shown in ${esc(tz)}.</p><a class="btn small" href="${url('booking.html')}">New booking</a></div>
    <h2 class="h3 mt-2">Upcoming</h2>${up.map(card).join('') || empty('No upcoming sessions.')}
    <h2 class="h3 mt-3">Past & cancelled</h2>${past.map(card).join('') || empty('None yet.')}`;
  pane().onclick = async (e) => {
    const c = e.target.closest('[data-cancel]');
    if (c) {
      const b = rows.find((x) => x.id === c.dataset.cancel);
      const reason = await dialog({ title: 'Cancel this booking?', body: `<p>${esc(b.service_title)} — ${esc(fmtDateTime(b.starts_at, tz))}</p><p class="small muted">Eligible payments are refunded to the original method according to the cancellation terms.</p><div class="field mt-1"><label for="cr">Reason (optional)</label><textarea id="cr" rows="3"></textarea></div>`,
        actions: [{ label: 'Keep booking', value: null, ghost: true }, { label: 'Cancel booking', collect: (d) => ({ reason: $('#cr', d).value }) }] });
      if (!reason) return;
      setBusy(c, true, 'Cancelling…');
      try {
        const r = await invoke('booking-cancel', { booking_id: b.id, reason: reason.reason });
        toast(r.refund === 'refunded' ? 'Cancelled. Your refund has been issued.' : r.refund === 'pending' ? 'Cancelled. Your refund will be processed by CRDC shortly.' : 'Booking cancelled.', 'success', 8000);
        bookings();
      } catch (err) { showError(err); setBusy(c, false); }
    }
    const r = e.target.closest('[data-resched]');
    if (r) reschedule(rows.find((x) => x.id === r.dataset.resched));
  };
}

async function reschedule(b) {
  const d = document.createElement('dialog'); d.className = 'modal wide';
  d.innerHTML = `<div class="modal-head"><h3>Reschedule ${esc(b.code)}</h3><button class="icon-btn" data-x aria-label="Close">${icon.close}</button></div>
    <div class="modal-body"><p class="small muted">Currently ${esc(fmtDateTime(b.starts_at, tz))}. Choose a new date (studio calendar), then a time (${esc(tz)}).</p>
      <div class="filters" data-dates><span class="small muted">Loading dates…</span></div><div class="slots mt-1" data-slots></div><div data-st class="mt-1"></div></div>
    <div class="modal-foot"><button class="btn small ghost" data-x>Close</button><button class="btn small" data-ok disabled>Confirm new time</button></div>`;
  document.body.appendChild(d); d.showModal();
  let chosen = null;
  const close = () => { d.close(); d.remove(); };
  try {
    const from = new Date().toISOString().slice(0, 10); const to = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
    const dates = await availableDates(b.service_id, from, to);
    $('[data-dates]', d).innerHTML = dates.length ? dates.slice(0, 24).map((x) => `<button class="chip" data-date="${x}">${esc(fmtDate(x, { weekday: 'short', day: 'numeric', month: 'short' }))}</button>`).join('') : '<p class="small muted">No open dates in the next 60 days. Please contact us.</p>';
  } catch (err) { showError(err, $('[data-st]', d)); }
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x]')) return close();
    const dt = e.target.closest('[data-date]');
    if (dt) {
      $$('[data-date]', d).forEach((x) => x.classList.toggle('is-active', x === dt)); chosen = null; $('[data-ok]', d).disabled = true;
      const slots = await availableSlots(b.service_id, dt.dataset.date).catch((err) => { showError(err, $('[data-st]', d)); return []; });
      $('[data-slots]', d).innerHTML = slots.map((s) => `<button class="slot" data-slot="${s.starts_at}">${esc(fmtTime(s.starts_at, tz))}</button>`).join('') || '<p class="small muted">No times left.</p>';
    }
    const sl = e.target.closest('[data-slot]');
    if (sl) { chosen = sl.dataset.slot; $$('[data-slot]', d).forEach((x) => x.classList.toggle('is-selected', x === sl)); $('[data-ok]', d).disabled = false; }
    const ok = e.target.closest('[data-ok]');
    if (ok && chosen) {
      setBusy(ok, true, 'Saving…');
      try {
        must(await db.rpc('reschedule_booking', { p_booking: b.id, p_start: chosen }));
        invoke('notify', { type: 'booking_rescheduled', id: b.id }).catch(() => {});
        close(); toast('Booking rescheduled. A confirmation email is on its way.', 'success'); bookings();
      } catch (err) { showError(err, $('[data-st]', d)); setBusy(ok, false); }
    }
  });
}

/* -------------------------------------------------------------- orders -- */
async function orders() {
  layout('customer-orders', 'Orders', '<p class="muted">Loading…</p>');
  const rows = must(await db.from('orders').select('*').neq('status', 'expired').order('created_at', { ascending: false }));
  const STEPS = ['paid', 'processing', 'shipped', 'delivered'];
  pane().innerHTML = rows.length ? rows.map((o) => {
    const at = STEPS.indexOf(o.status); const t = o.tracking || {};
    return `<article class="booking-card">
      <div class="flex between"><div><p class="eyebrow mb-0">${esc(o.code)} · ${esc(fmtDate(o.created_at, { dateStyle: 'medium' }))}</p><h3>${o.items.map((i) => esc(i.title)).join(', ')}</h3></div>${statusBadge(o.status)}</div>
      ${at >= 0 ? `<ol class="track">${STEPS.map((s, i) => `<li class="${i <= at ? 'is-done' : ''}">${statusLabel(s)}</li>`).join('')}</ol>` : ''}
      <dl class="specs small"><dt>Total</dt><dd>${money(o.total_paise, o.currency)}</dd>
        ${t.carrier || t.number ? `<dt>Tracking</dt><dd>${esc(t.carrier || '')} ${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.number || 'Track')}</a>` : esc(t.number || '')}</dd>` : ''}
        ${t.note ? `<dt>Note</dt><dd>${esc(t.note)}</dd>` : ''}
        <dt>Ship to</dt><dd>${esc([o.shipping_address?.name, o.shipping_address?.city, o.shipping_address?.country].filter(Boolean).join(', '))}</dd></dl>
      <div data-inv="${o.id}"></div>
    </article>`;
  }).join('') : empty('No orders yet.', `<a href="${url('artworks.html')}">Browse artworks</a>`);
  const inv = must(await db.from('invoices').select('id,number,ref_id').eq('purpose', 'order'));
  inv.forEach((i) => { const el = $(`[data-inv="${i.ref_id}"]`); if (el) el.innerHTML = `<a class="link-arrow small" href="${url('customer/invoice.html?id=' + i.id)}">Invoice ${esc(i.number)} ${icon.arrow}</a>`; });
}

/* ------------------------------------------------------------ requests -- */
const KIND = { commission: 'Commission', material: 'Custom material', collaboration: 'Collaboration', research_submission: 'Research submission', fellowship: 'Fellowship', enquiry: 'Enquiry', artwork_enquiry: 'Artwork enquiry', interview: 'Interview' };
async function requests() {
  layout('customer-requests', 'Commissions, materials & quotations', '<p class="muted">Loading…</p>');
  await db.rpc('claim_requests');
  const [reqs, quotes] = await Promise.all([db.from('requests').select('*').order('created_at', { ascending: false }), db.from('quotes').select('*').order('created_at', { ascending: false })]);
  const qs_ = must(quotes);
  const rows = must(reqs);
  const quoteCard = (q) => {
    const balance = q.total_paise - (q.status === 'deposit_paid' ? q.deposit_paise : 0);
    const due = q.status === 'accepted' ? (q.deposit_paise > 0 ? q.deposit_paise : q.total_paise) : q.status === 'deposit_paid' ? balance : 0;
    const expired = q.valid_until && new Date(q.valid_until + 'T23:59:59') < new Date() && q.status === 'sent';
    return `<div class="quote">
      <div class="flex between"><div><p class="eyebrow mb-0">Quotation ${esc(q.number)}</p><strong>${esc(q.title || '')}</strong></div>${statusBadge(expired ? 'expired' : q.status)}</div>
      ${q.message ? `<p class="small">${esc(q.message)}</p>` : ''}
      <table class="data small"><tbody>${(q.items || []).map((i) => `<tr><td>${esc(i.label)}${i.category ? ` <span class="muted">· ${esc(i.category)}</span>` : ''}</td><td class="right">${money(i.amount_paise, q.currency)}</td></tr>`).join('')}
        ${q.discount_paise ? `<tr><td>Discount</td><td class="right">− ${money(q.discount_paise, q.currency)}</td></tr>` : ''}
        <tr><td><strong>Total</strong></td><td class="right"><strong>${money(q.total_paise, q.currency)}</strong></td></tr>
        ${q.deposit_paise ? `<tr><td>Deposit to begin</td><td class="right">${money(q.deposit_paise, q.currency)}</td></tr>` : ''}</tbody></table>
      ${q.valid_until ? `<p class="small muted">Valid until ${esc(fmtDate(q.valid_until))}</p>` : ''}
      <div class="flex mt-1" data-q="${q.id}">
        ${q.status === 'sent' && !expired ? `<button class="btn small" data-accept>Accept quotation</button><button class="btn small ghost" data-decline>Decline</button>` : ''}
        ${due > 0 ? `<button class="btn small gold" data-payq>Pay ${q.status === 'accepted' && q.deposit_paise > 0 ? 'deposit' : 'balance'} — ${money(due, q.currency)}</button>` : ''}
      </div><div data-qs="${q.id}" aria-live="polite"></div></div>`;
  };
  pane().innerHTML = rows.length ? rows.map((r) => `<article class="booking-card">
    <div class="flex between"><div><p class="eyebrow mb-0">${esc(KIND[r.kind] || r.kind)} · ${esc(r.code)} · ${esc(fmtDate(r.created_at, { dateStyle: 'medium' }))}</p><h3>${esc(r.subject || KIND[r.kind])}</h3></div>${statusBadge(r.status)}</div>
    <details class="small"><summary>Your submission</summary><dl class="specs mt-1">${Object.entries(r.data || {}).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `<dt>${esc(statusLabel(k))}</dt><dd>${esc(Array.isArray(v) ? v.join(', ') : v)}</dd>`).join('')}
      ${(r.attachments || []).length ? `<dt>Files</dt><dd>${r.attachments.map((a) => `<button class="link" data-file="${esc(a.path)}">${esc(a.name)}</button>`).join(', ')}</dd>` : ''}</dl></details>
    ${qs_.filter((q) => q.request_id === r.id).map(quoteCard).join('') || (['new', 'reviewing'].includes(r.status) ? '<p class="small muted mt-1">Under review. Any quotation will appear here and be emailed to you.</p>' : '')}
  </article>`).join('') : empty('No requests yet.', `<a href="${url('commissions.html')}">Request a commission</a> · <a href="${url('materials.html')}">Custom materials</a>`);

  pane().onclick = async (e) => {
    const f = e.target.closest('[data-file]'); if (f) { try { open(await signedUrl(f.dataset.file), '_blank', 'noopener'); } catch (err) { showError(err); } return; }
    const box = e.target.closest('[data-q]'); if (!box) return;
    const id = box.dataset.q; const st = $(`[data-qs="${id}"]`);
    const btn = e.target.closest('button'); if (!btn) return;
    try {
      if (btn.matches('[data-accept],[data-decline]')) {
        const accept = btn.matches('[data-accept]');
        if (!(await confirmDialog(accept ? 'Accept this quotation?' : 'Decline this quotation?', accept ? 'You can then pay the deposit or full amount online to begin.' : 'CRDC will be notified. You can still write to us to discuss it.', accept ? 'Accept' : 'Decline'))) return;
        setBusy(btn, true); must(await db.rpc('respond_quote', { p_quote: id, p_accept: accept })); requests(); return;
      }
      if (btn.matches('[data-payq]')) {
        setBusy(btn, true, 'Starting payment…');
        const r = await pay({ purpose: 'quote', quote_id: id }, { onStatus: (m) => { st.innerHTML = `<p class="small muted">${esc(m)}</p>`; } });
        if (r.status === 'paid') { toast('Payment confirmed. Thank you.', 'success'); requests(); }
        else st.innerHTML = r.status === 'pending' ? notice('info', 'Processing. ', 'Your bank has not confirmed the payment yet. You will receive an email when it does.') : notice('error', 'Not confirmed. ', 'Payment could not be confirmed; any amount charged will be refunded.');
        setBusy(btn, false);
      }
    } catch (err) { setBusy(btn, false); if (err.cancelled) st.innerHTML = notice('info', 'Payment not completed. ', err.message); else showError(err, st); }
  };
}

/* ------------------------------------------------------------- profile -- */
async function profilePage() {
  layout('customer-profile', 'Profile & documents', '');
  const p = profile; const a = p.address || {};
  let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch { zones = [CONFIG.STUDIO_TIMEZONE]; }
  const f = (n, l, v, t = 'text', ac = '') => `<div class="field"><label for="p-${n}">${l}</label><input id="p-${n}" name="${n}" type="${t}" value="${esc(v || '')}" autocomplete="${ac}"></div>`;
  pane().innerHTML = `
    <form class="form form-grid" data-profile novalidate>
      ${f('full_name', 'Full name', p.full_name, 'text', 'name')}<div class="field"><label>Email</label><input value="${esc(user.email)}" readonly></div>
      ${f('phone', 'Phone', p.phone, 'tel', 'tel')}${f('country', 'Country', p.country, 'text', 'country-name')}
      <div class="field"><label for="p-tz">Time zone</label><select id="p-tz" name="timezone">${zones.map((z) => `<option ${z === (p.timezone || userTimeZone()) ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></div><div></div>
      <h3 class="form-heading full">Shipping address</h3>
      <div class="full">${f('line1', 'Address line 1', a.line1, 'text', 'address-line1')}</div><div class="full">${f('line2', 'Address line 2', a.line2, 'text', 'address-line2')}</div>
      ${f('city', 'City', a.city, 'text', 'address-level2')}${f('state', 'State', a.state, 'text', 'address-level1')}${f('postcode', 'Postcode', a.postcode, 'text', 'postal-code')}${f('acountry', 'Country', a.country, 'text', 'country-name')}
      <label class="check full"><input type="checkbox" name="marketing_opt_in" ${p.marketing_opt_in ? 'checked' : ''}> Receive the CRDC newsletter</label>
      <div class="full flex between"><span data-st></span><button class="btn" type="submit">Save profile</button></div>
    </form>
    <h2 class="h3 mt-3">Password</h2>
    <form class="form form-grid" data-pw novalidate><div class="field"><label for="np">New password</label><input id="np" name="password" type="password" minlength="10" required autocomplete="new-password"></div>
      <div class="field" style="align-self:end"><button class="btn ghost" type="submit">Change password</button></div></form>
    <h2 class="h3 mt-3">My documents</h2>
    <p class="small muted">Private files shared with CRDC — references, contracts, images. Only you and authorised CRDC staff can open them.</p>
    <label class="dropzone mt-1"><input type="file" multiple hidden data-docs><span>Drop files or <u>browse</u> — up to ${CONFIG.MAX_UPLOAD_MB} MB each.</span></label>
    <div class="flex between mt-1"><span></span><button class="btn small" data-upload>Upload</button></div>
    <ul class="file-list" data-doc-list></ul>`;
  const form = $('[data-profile]');
  form.onsubmit = async (e) => {
    e.preventDefault(); const btn = $('button[type=submit]', form); setBusy(btn, true, 'Saving…');
    const v = Object.fromEntries(new FormData(form).entries());
    try {
      must(await db.from('profiles').update({ full_name: v.full_name, phone: v.phone, country: v.country, timezone: v.timezone, marketing_opt_in: !!v.marketing_opt_in,
        address: { name: v.full_name, phone: v.phone, line1: v.line1, line2: v.line2, city: v.city, state: v.state, postcode: v.postcode, country: v.acountry } }).eq('id', user.id));
      toast('Profile saved.', 'success'); profile = await currentProfile();
    } catch (err) { showError(err); }
    setBusy(btn, false);
  };
  const pw = $('[data-pw]');
  pw.onsubmit = async (e) => {
    e.preventDefault(); if (!validate(pw)) return;
    try { must(await db.auth.updateUser({ password: pw.password.value })); pw.reset(); toast('Password changed.', 'success'); } catch (err) { showError(err); }
  };
  const files = fileDrop($('[data-docs]'));
  const list = async () => {
    const { data } = await db.storage.from(CONFIG.UPLOADS_BUCKET).list(user.id, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
    $('[data-doc-list]').innerHTML = (data || []).filter((o) => o.id).map((o) => `<li><span>${esc(o.name.replace(/^[a-z0-9]+-[a-z0-9]+-/, ''))} · ${esc(fmtDate(o.created_at, { dateStyle: 'medium' }))}</span><button class="chip" data-open="${esc(user.id + '/' + o.name)}">Open</button></li>`).join('') || '<li class="muted small">No documents yet.</li>';
  };
  $('[data-upload]').onclick = async (e) => {
    const btn = e.currentTarget; if (!files().length) return toast('Choose files first.');
    setBusy(btn, true, 'Uploading…');
    try { await uploadFiles(files()); toast('Uploaded.', 'success'); $$('.file-list')[0].innerHTML = ''; files().length = 0; await list(); } catch (err) { showError(err); }
    setBusy(btn, false);
  };
  pane().addEventListener('click', async (e) => { const o = e.target.closest('[data-open]'); if (o) { try { open(await signedUrl(o.dataset.open), '_blank', 'noopener'); } catch (err) { showError(err); } } });
  list();
}

/* ------------------------------------------------------------- invoice -- */
async function invoice() {
  const inv = must(await db.from('invoices').select('*').eq('id', qs('id')).maybeSingle());
  if (!inv) { layout('', 'Invoice', empty('Invoice not found.')); return; }
  document.title = `Invoice ${inv.number} — CRDC`;
  const b = inv.billed_to || {}; const addr = b.address || b;
  const items = [...(inv.items || [])];
  const sum = items.reduce((n, i) => n + (i.amount_paise ?? i.price_paise ?? 0), 0);
  if (sum < inv.total_paise) items.push({ label: 'Shipping, packing & insurance', amount_paise: inv.total_paise - sum });
  view().innerHTML = `<section class="invoice-page"><div class="invoice">
    <div class="flex between"><img src="${url('assets/logo/crdc-wordmark-midnight.svg')}" alt="CRDC" class="inv-logo"><div class="right"><p class="eyebrow mb-0">Invoice</p><h1>${esc(inv.number)}</h1><p class="small">${esc(fmtDate(inv.issued_at))}</p></div></div>
    <div class="split top mt-2"><div><p class="eyebrow">Billed to</p><p>${esc(b.name || '')}<br>${esc(b.email || '')}${b.phone ? '<br>' + esc(b.phone) : ''}${addr.line1 ? '<br>' + esc([addr.line1, addr.line2, addr.city, addr.state, addr.postcode, addr.country].filter(Boolean).join(', ')) : ''}</p></div>
      <div><p class="eyebrow">From</p><p data-from>CRDC</p></div></div>
    <table class="data mt-2"><thead><tr><th>Description</th><th class="right">Amount</th></tr></thead><tbody>
      ${items.map((i) => `<tr><td>${esc(i.description || i.title || i.label)}</td><td class="right">${money(i.amount_paise ?? i.price_paise, inv.currency)}</td></tr>`).join('')}
      <tr><td><strong>Total paid</strong></td><td class="right"><strong>${money(inv.total_paise, inv.currency)}</strong></td></tr></tbody></table>
    <p class="small muted mt-2">Paid online via Razorpay. This is a computer-generated receipt of payment.</p>
    <div class="flex mt-2 no-print"><button class="btn" onclick="print()">Print / save as PDF</button><a class="btn ghost" href="${url('customer/dashboard.html')}">Back to account</a></div>
  </div></section>`;
  const { getSetting } = await import('./database.js');
  const site = await getSetting('site');
  $('[data-from]').innerHTML = `${esc(site.name)}${site.expansion ? ' — ' + esc(site.expansion) : ''}<br>${esc(site.address)}<br>${esc(site.email)}${site.gstin ? '<br>GSTIN ' + esc(site.gstin) : ''}`;
}

const PAGES = { 'customer-dashboard': dashboard, 'customer-bookings': bookings, 'customer-orders': orders, 'customer-requests': requests, 'customer-profile': profilePage, 'customer-invoice': invoice };
export async function render(page) {
  if (!isConfigured()) {
    view().innerHTML = `<section class="portal-wrap is-ivory"><div class="wrap wrap-narrow"><h1>My CRDC</h1>${configNotice('Customer accounts — bookings, orders, quotations, invoices and documents —')}
      <p class="mt-2 muted">Once connected, this area shows your bookings (with reschedule and cancel), artwork orders with tracking, commission and material requests with quotations to accept and pay, payment history, invoices, notifications and private documents.</p></div></section>`;
    return;
  }
  user = await requireUser();
  db = await supabase();
  profile = await currentProfile();
  tz = profile?.timezone || userTimeZone();
  await PAGES[page]();
}
