/* ==========================================================================
   CRDC Admin — Settings
   Website text and structure (site details, theme colours, logo, navigation,
   footer, homepage, about, founding story, founder, fellowship, privacy),
   staff role permissions, and one-click import of the starter content.
   Editors are generated from the shape of the starter content in
   js/content.js, so every field there is editable here.
   ========================================================================== */
import { $, $$, esc, url, toast, showError, confirmDialog } from '../components.js';
import { must, saveSetting, getSetting, SEED } from '../database.js';
import { ctx, area } from './shell.js';
import { formHTML, readForm, wireForm } from './ui.js';
import { STATES, GSTIN_RE, PAN_RE, stateCode } from '../hsn.js';

const PAGES = [
  ['site', 'Site & contact'], ['theme', 'Colours & logo'], ['nav', 'Navigation'], ['footer', 'Footer'],
  ['page:home', 'Homepage'], ['page:about', 'About'], ['page:story', 'Founding story'], ['page:founder', 'Founder'],
  ['page:fellowship', 'Fellowship page'], ['page:privacy', 'Privacy & terms'],
  ['tax', 'GST & PAN (on bills)'], ['support', 'Support contacts (on bills)'], ['payment_details', 'Payment details (commissions & artworks)'],
];
const EXTRA = {
  'page:fellowship': { title: 'A year inside the laboratory.', status: 'The first call for applications will be announced here and in the newsletter.', body: '' },
  'page:privacy': { body: '', updated: '' },
  tax: { legal_name: '', gstin: '', pan: '', state: '', gst_quotes: false, gst_consultations: false, gst_artworks: false },
  support: { phone: '+91 7558702489', email: 'crdcoffice01@gmail.com', email_alt: 'crdcoffice01@crdc.co.in', note: '' },
  payment_details: { bank_details: '', payment_link: '', note: 'Advance payments are non-refundable once work has begun, unless agreed otherwise in writing.' },
};
const HINTS = {
  expansion: 'Official expansion of “CRDC”. Leave empty until it is final — the site then shows only the acronym.',
  descriptor: 'Shown beside the logo and in the footer.', email: 'Public contact address.',
  legal_name: 'Name registered for GST, if different from CRDC. Printed on bills.',
  gstin: '15 characters, e.g. 19ABCDE1234F1Z5. Printed on every quotation and invoice.',
  pan: '10 characters, e.g. ABCDE1234F. Printed on bills. Only staff can see this setting; clients see it only on their own bills.',
  state: 'The state you are registered in. Decides CGST + SGST (same state) or IGST (other states).',
  gst_quotes: 'New commission and artwork quotations start with “Add GST”. You can switch it off on any quotation.',
  gst_consultations: 'Consultation prices include GST; their invoices show the SAC code and the GST inside the price. Set the SAC and rate on each service in Services & pricing.',
  gst_artworks: 'Artwork prices include GST; order invoices show the HSN code and the GST inside the price. Set the HSN and rate on each artwork.',
  bank_details: 'Shown to clients when you request a commission or artwork payment. One item per line, e.g. account name, bank, account number, IFSC, UPI ID. You can still change it for each quotation.',
  payment_link: 'Optional. Used as the default payment link. Do not use the Razorpay account that is registered for consultations only.',
  email_alt: 'Second support email, printed with the phone number on every quotation, receipt and invoice.',
  hero_images: 'Images for the opening slideshow (paths or uploaded URLs).', selected_projects: 'Research project slugs.',
};

const LABELS = { legal_name: 'Legal name', gstin: 'GSTIN', pan: 'PAN', state: 'State of registration',
  gst_quotes: 'Add GST to new commission & artwork quotations', gst_consultations: 'Consultation invoices include GST', gst_artworks: 'Artwork order invoices include GST' };
const human = (k) => k.replace(/^data\./, '').replace(/_/g, ' ').replace(/\b\w/, (c) => c.toUpperCase());
const isImg = (k, v) => /(image|portrait|logo|cover|poster)/.test(k) || (typeof v === 'string' && /\.(jpe?g|png|webp|svg|gif)$/i.test(v));

/** Derive form fields from a sample value (recursively for lists of objects). */
function schemaFrom(sample, prefix = '') {
  return Object.entries(sample).map(([k, v]) => {
    const key = prefix + k; const label = LABELS[k] || human(k); const hint = HINTS[k];
    if (k === 'state' && !prefix) return { key, label, type: 'select', options: STATES.map(([c, n]) => [n, `${n} (${c})`]), hint };
    if (Array.isArray(v)) {
      if (v.length && typeof v[0] === 'object') {
        const merged = Object.assign({}, ...v.map((x) => Object.fromEntries(Object.entries(x).filter(([, y]) => !Array.isArray(y) || y.length))));
        if (v.some((x) => Array.isArray(x.children))) merged.children = [{ label: '', href: '', note: '' }];
        return { key, label, type: 'repeater', item: label.replace(/s$/, '').toLowerCase(), fields: schemaFrom(merged), hint };
      }
      if (v.length && isImg(k, v[0])) return { key, label, type: 'images', captions: false, hint };
      return { key, label, type: 'lines', hint };
    }
    if (typeof v === 'boolean') return { key, label, type: 'checkbox', hint };
    if (typeof v === 'number') return { key, label, type: 'number', hint };
    if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return { key, label, type: 'color', hint };
    if (k === 'cv_file' || k === 'file') return { key, label, type: 'file', full: true, hint };
    if (isImg(k, v)) return { key, label, type: 'image', full: true, hint };
    if (k === 'body' || (typeof v === 'string' && /<\/?(p|ul|ol|h\d)\b/.test(v))) return { key, label, type: 'richtext', hint };
    if (k === 'updated') return { key, label: 'Last updated', type: 'date' };
    if (k === 'bank_details') return { key, label: 'Bank / UPI details', type: 'textarea', full: true, rows: 6, hint };
    if (typeof v === 'string' && v.length > 90) return { key, label, type: 'textarea', full: true, rows: Math.min(8, Math.ceil(v.length / 110) + 1), hint };
    if (v && typeof v === 'object') return { section: label };
    return { key, label, hint, full: k === 'title' || k === 'tagline' };
  });
}

async function editSetting(key) {
  const sample = { ...(SEED.SETTINGS[key] ?? {}), ...(EXTRA[key] || {}) };
  if (key === 'site') delete sample.gstin; // now under GST & PAN
  const isList = Array.isArray(SEED.SETTINGS[key]);
  const current = await getSetting(key);
  const fields = isList ? [{ key: 'items', label: 'Menu items', type: 'repeater', item: 'menu item', fields: schemaFrom(Object.assign({}, ...SEED.SETTINGS[key], { children: [{ label: '', href: '', note: '' }] })) }] : schemaFrom(sample);
  const values = isList ? { items: current } : { ...sample, ...current };
  $('[data-pane]').innerHTML = `<form data-setting>${formHTML(fields, values)}
    <div class="flex between mt-2 sticky-save"><span class="small muted">${key === 'nav' ? 'Items with sub-items show as menus. Links are page file names, e.g. research.html.' : 'Changes appear on the website immediately after saving.'}</span>
    <div class="flex"><button type="button" class="btn small ghost" data-reset>Restore starter text</button><button class="btn small" type="submit">Save</button></div></div></form>`;
  const form = $('[data-setting]');
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const v = readForm($('[data-scope]', form), fields, {});
      if (key === 'tax') {
        v.gstin = (v.gstin || '').toUpperCase().replace(/\s+/g, ''); v.pan = (v.pan || '').toUpperCase().replace(/\s+/g, '');
        if (v.gstin && !GSTIN_RE.test(v.gstin)) throw new Error('GSTIN is not valid (15 characters, e.g. 19ABCDE1234F1Z5)');
        if (v.pan && !PAN_RE.test(v.pan)) throw new Error('PAN is not valid (10 characters, e.g. ABCDE1234F)');
        if (v.gstin && v.pan && v.gstin.slice(2, 12) !== v.pan) throw new Error('The PAN does not match characters 3–12 of the GSTIN');
        if (v.gstin && v.state && v.gstin.slice(0, 2) !== stateCode(v.state)) throw new Error(`The GSTIN starts with ${v.gstin.slice(0, 2)}, but ${v.state} is state code ${stateCode(v.state)}`);
        if ((v.gst_quotes || v.gst_consultations || v.gst_artworks) && (!v.gstin || !v.state)) throw new Error('Add your GSTIN and state before switching GST on');
      }
      const value = isList ? v.items.map((it) => ({ ...it, children: it.children?.filter((c) => c.label && c.href).length ? it.children.filter((c) => c.label && c.href) : undefined, href: it.children?.some((c) => c.label) ? undefined : it.href })) : v;
      await saveSetting(key, value); toast('Saved. Reload the website to see the change.', 'success');
    } catch (err) { showError(err); }
  };
  $('[data-reset]', form).onclick = async () => {
    if (!(await confirmDialog('Restore the starter text?', 'This replaces the saved version of this section with the original starter content.', 'Restore'))) return;
    await saveSetting(key, SEED.SETTINGS[key] ?? EXTRA[key]); editSetting(key);
  };
}

async function roles() {
  const PERMS = [['content', 'Content & pages'], ['bookings', 'Bookings & calendar'], ['requests', 'Requests & quotes'], ['shop', 'Artworks & orders'], ['pricing', 'Services & pricing'], ['education', 'Courses'], ['customers', 'Customers'], ['analytics', 'Analytics'], ['settings', 'Settings']];
  const R = ['staff', 'editor', 'manager', 'admin'];
  const rows = must(await ctx.db.from('role_permissions').select('*'));
  const has = (r, p) => rows.some((x) => x.role === r && x.perm === p);
  $('[data-pane]').innerHTML = `<p class="muted">Choose what each staff role can manage. The database enforces these permissions for every request. Assign roles to people in Customers.</p>
    <div class="table-wrap"><table class="data"><thead><tr><th>Permission</th>${R.map((r) => `<th class="center">${r}</th>`).join('')}</tr></thead><tbody>
    ${PERMS.map(([p, l]) => `<tr><td>${l}</td>${R.map((r) => `<td class="center"><input type="checkbox" data-rp="${r}:${p}" ${has(r, p) ? 'checked' : ''} ${r === 'admin' && p === 'settings' ? 'disabled' : ''}></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="mt-1"><button class="btn small" data-save-roles>Save permissions</button></p>`;
  $('[data-save-roles]').onclick = async () => {
    try {
      const want = $$('[data-rp]').filter((c) => c.checked).map((c) => { const [role, perm] = c.dataset.rp.split(':'); return { role, perm }; });
      must(await ctx.db.from('role_permissions').delete().neq('role', '__none__'));
      must(await ctx.db.from('role_permissions').insert(want));
      toast('Permissions saved.', 'success');
    } catch (err) { showError(err); }
  };
}

async function importer() {
  $('[data-pane]').innerHTML = `<div class="prose"><p>Copies the starter content written for CRDC (from <code>js/content.js</code>) into the database: website text, ${SEED.ENTRIES.length} archive entries, ${SEED.ARTWORKS.length} artworks, ${SEED.SERVICE_CATEGORIES.length} consultancy categories, ${SEED.SERVICES.length} services and ${SEED.COURSES.length} courses.</p>
    <p><strong>Existing records are never overwritten</strong> — anything with the same slug is skipped. Run it once after setting up the database.</p>
    <p class="notice"><strong>Before accepting payments:</strong> the starter consultation prices are placeholders. Review every price in Services & pricing.</p></div>
    <label class="check mt-1"><input type="checkbox" data-imp-settings checked> Include website text (only sections not yet saved)</label>
    <p class="mt-1"><button class="btn" data-import>Import starter content</button></p><pre class="small" data-log></pre>`;
  $('[data-import]').onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; const log = $('[data-log]'); const say = (m) => { log.textContent += m + '\n'; };
    try {
      if ($('[data-imp-settings]').checked) {
        const existing = new Set(must(await ctx.db.from('site_settings').select('key')).map((r) => r.key));
        const add = Object.entries(SEED.SETTINGS).filter(([k]) => !existing.has(k)).map(([key, value]) => ({ key, value }));
        if (add.length) must(await ctx.db.from('site_settings').insert(add)); say(`Website text: ${add.length} section(s) added.`);
      }
      const up = async (table, rows, conflict, label) => { must(await ctx.db.from(table).upsert(rows, { onConflict: conflict, ignoreDuplicates: true })); say(`${label}: ${rows.length} checked.`); };
      await up('service_categories', SEED.SERVICE_CATEGORIES.map((c) => ({ ...c, image: c.image?.replace('-sm.jpg', '.jpg') })), 'slug', 'Consultancy categories');
      await up('services', SEED.SERVICES, 'slug', 'Services');
      await up('artworks', SEED.ARTWORKS, 'slug', 'Artworks');
      await up('courses', SEED.COURSES, 'slug', 'Courses');
      await up('entries', SEED.ENTRIES.map((x) => ({ ...x, author_id: ctx.profile.id })), 'collection,slug', 'Archive entries');
      say('Done.'); toast('Starter content imported.', 'success');
    } catch (err) { showError(err); say('Stopped: ' + err.message); }
    btn.disabled = false;
  };
}

export async function render() {
  const tabs = [...PAGES, ...(ctx.isAdmin() ? [['__roles', 'Roles & permissions'], ['__import', 'Import starter content']] : [])];
  area().innerHTML = `<div class="settings-layout"><nav class="settings-nav">${tabs.map(([k, l], i) => `<button class="${i === 0 ? 'is-active' : ''}" data-set="${esc(k)}">${esc(l)}</button>`).join('')}
    <a class="small mt-1" href="${url('index.html')}" target="_blank">Open website ↗</a></nav><div data-pane></div></div>`;
  wireForm(area());
  const show = (k) => (k === '__roles' ? roles() : k === '__import' ? importer() : editSetting(k));
  area().addEventListener('click', (e) => { const b = e.target.closest('[data-set]'); if (!b) return; $$('[data-set]').forEach((x) => x.classList.toggle('is-active', x === b)); show(b.dataset.set); });
  show(tabs[0][0]);
}
