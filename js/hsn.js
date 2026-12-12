/* ==========================================================================
   CRDC — HSN / SAC codes and GST
   A short list of the codes CRDC is likely to bill under, a search dropdown
   for any input with data-hsn, and the GST arithmetic shared by the admin
   quotation builder and the printed bills (the database repeats the same
   arithmetic for quotation totals).
   Suggested rates are a starting point only (GST rates changed on
   22 September 2025): confirm each code and rate with your accountant.
   Any 4–8 digit code can be typed in, not only the ones listed.
   ========================================================================== */
import { esc, money } from './components.js';

/** [code, description, suggested GST % or null when it must be chosen] */
export const HSN = [
  // Goods — works of art
  ['9701', 'Paintings, drawings and pastels executed entirely by hand; collages, mosaics', 5],
  ['9702', 'Original engravings, prints and lithographs', 5],
  ['9703', 'Original sculptures and statuary, in any material', 5],
  ['9706', 'Antiques of an age exceeding one hundred years', null],
  ['4911', 'Printed pictures, designs, photographs and art prints (reproductions)', null],
  ['4901', 'Printed books, brochures and catalogues', 0],
  ['4414', 'Wooden frames for paintings, photographs and mirrors', null],
  // Goods — colours, pigments and materials
  ['3213', "Artists', students' or signboard painters' colours", 18],
  ['3212', 'Pigments dispersed in non-aqueous media; dyes put up for retail sale', null],
  ['3206', 'Other colouring matter; inorganic pigments and preparations', null],
  ['3204', 'Synthetic organic colouring matter and preparations', null],
  ['3203', 'Colouring matter of vegetable or animal origin (natural dyes, lac, indigo)', null],
  ['2530', 'Earth colours and other mineral substances', null],
  ['3208', 'Paints and varnishes in a non-aqueous medium (oil, resin)', 18],
  ['3209', 'Paints and varnishes in an aqueous medium', 18],
  ['3214', 'Glazier’s putty, grafting putty, resin cements, gesso and fillers', null],
  ['3407', 'Modelling pastes and dental wax', null],
  ['2515', 'Marble, travertine and other calcareous stone, crude or roughly trimmed', null],
  ['6802', 'Worked monumental or building stone (marble, granite) and articles thereof', null],
  ['5901', 'Prepared painting canvas; tracing cloth', null],
  ['4802', 'Uncoated drawing and art paper', null],
  ['9608', 'Pens, markers, crayons and drawing charcoal', null],
  ['9609', 'Pencils, crayons, pastels, chalks and drawing charcoals', null],
  ['9603', 'Brushes (including artists’ paint brushes)', null],
  // Services (SAC)
  ['998311', 'Management consulting and management services', 18],
  ['998399', 'Other professional, technical and business services (art consultancy, authentication)', 18],
  ['998391', 'Specialty design services (interior, industrial and other design)', 18],
  ['998392', 'Design originals', 18],
  ['998346', 'Technical testing and analysis services (material and pigment analysis)', 18],
  ['9981', 'Research and development services (materials, pigments, conservation research)', 18],
  ['998596', 'Events, exhibitions, conventions and trade shows organisation', 18],
  ['998719', 'Maintenance and repair of other goods (restoration of objects)', 18],
  ['998739', 'Installation services of other goods', 18],
  ['998540', 'Packaging services', 18],
  ['996812', 'Courier services', 18],
  ['999293', 'Commercial training and coaching services (workshops, courses)', 18],
  ['999294', 'Other education and training services', null],
  ['999632', 'Services of authors, composers, sculptors and other artists (not performing artists)', 18],
];
export const GST_RATES = [0, 0.25, 3, 5, 18, 40];

/** GST state codes (first two digits of a GSTIN). */
export const STATES = [
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'],
  ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'],
  ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'],
  ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'],
  ['35', 'Andaman and Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other Territory'], ['96', 'Outside India (export)'],
];
export const stateCode = (name) => STATES.find(([, n]) => n.toLowerCase() === String(name || '').trim().toLowerCase())?.[0] || '';
export const stateLabel = (name) => (name ? `${name}${stateCode(name) ? ` (${stateCode(name)})` : ''}` : '');
export const hsnInfo = (code) => HSN.find(([c]) => c === String(code || '').trim());
export const isService = (code) => /^99/.test(String(code || ''));

/* ------------------------------------------------------------ arithmetic -- */
const rdiv = (a, b) => { const A = BigInt(a), B = BigInt(b); return Number((2n * A + B) / (2n * B)); }; // round half up, a,b >= 0
const bp = (rate) => Math.round(Number(rate || 0) * 100); // basis points

/**
 * GST breakup. mode: 'none' | 'exclusive' (GST added on top) | 'inclusive' (prices include GST).
 * The discount is shared across lines in proportion to their amounts, before tax.
 * Returns { lines:[{...item, net, taxable, tax, cgst, sgst, igst}], taxable, cgst, sgst, igst, tax, total, inter, byRate }
 */
export function gstBreakup({ items = [], discount_paise = 0, mode = 'none', supplyState = '', homeState = '' }) {
  const sub = items.reduce((s, i) => s + (Number(i.amount_paise) || 0), 0);
  const disc = Math.min(Number(discount_paise) || 0, sub);
  const inter = !!(supplyState && homeState && supplyState.trim().toLowerCase() !== homeState.trim().toLowerCase());
  const out = { lines: [], taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0, total: 0, inter, byRate: {} };
  for (const it of items) {
    const a = Number(it.amount_paise) || 0;
    const net = sub > 0 ? a - rdiv(disc * a, sub) : a;
    const r = it.gst_rate === '' || it.gst_rate == null ? null : Number(it.gst_rate);
    let taxable = net; let tax = 0;
    if (mode === 'exclusive' && r) tax = rdiv(net * bp(r), 10000);
    if (mode === 'inclusive' && r) { taxable = rdiv(net * 10000, 10000 + bp(r)); tax = net - taxable; }
    const cgst = inter ? 0 : Math.floor(tax / 2); const sgst = inter ? 0 : tax - cgst; const igst = inter ? tax : 0;
    out.lines.push({ ...it, rate: r, net, taxable, tax, cgst, sgst, igst });
    out.taxable += taxable; out.tax += tax; out.cgst += cgst; out.sgst += sgst; out.igst += igst;
    if (mode !== 'none' && r != null) { const k = String(r); (out.byRate[k] ||= { taxable: 0, tax: 0 }); out.byRate[k].taxable += taxable; out.byRate[k].tax += tax; }
  }
  out.total = mode === 'exclusive' ? out.taxable + out.tax : out.lines.reduce((s, l) => s + l.net, 0);
  return out;
}

/* ------------------------------------------------------- search dropdown -- */
// Any <input data-hsn> gets a dropdown of matching codes. Choosing a code
// with a suggested rate also sets the GST select in the same row or form
// (.ql-gst, or the gst_rate field of an admin form).
let wired = false;
export function wireHsnPicker(root = document) {
  if (wired) return; wired = true;
  const close = () => document.querySelectorAll('.hsn-list').forEach((l) => l.remove());
  const show = (input) => {
    close();
    const q = input.value.trim().toLowerCase();
    const kind = input.dataset.hsn; // 'goods' | 'services' | ''
    const words = q.split(/\s+/).filter(Boolean);
    const hits = HSN.filter(([c, d]) => (kind === 'goods' ? !isService(c) : kind === 'services' ? isService(c) : true)
      && (!words.length || words.every((w) => c.startsWith(w) || d.toLowerCase().includes(w)))).slice(0, 40);
    const ul = document.createElement('ul'); ul.className = 'hsn-list'; ul.setAttribute('role', 'listbox');
    ul.innerHTML = hits.length ? hits.map(([c, d, r]) => `<li role="option"><button type="button" data-hsn-pick="${c}" data-rate="${r ?? ''}"><strong>${c}</strong> <span>${esc(d)}</span>${r != null ? ` <em>${r}%</em>` : ''}</button></li>`).join('')
      : `<li class="muted">${/^\d{4,8}$/.test(q) ? 'Not in the list — the code you typed will be used.' : 'No match. Type a 4–8 digit code, or search by words (e.g. painting, consulting).'}</li>`;
    input.parentElement.appendChild(ul);
  };
  root.addEventListener('focusin', (e) => { if (e.target.matches?.('input[data-hsn]')) show(e.target); });
  root.addEventListener('input', (e) => { if (e.target.matches?.('input[data-hsn]')) show(e.target); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  root.addEventListener('mousedown', (e) => { if (e.target.closest('.hsn-list')) e.preventDefault(); }, true);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hsn-pick]');
    if (b) {
      const input = b.closest('.hsn-pick').querySelector('input[data-hsn]');
      input.value = b.dataset.hsnPick;
      const scope = input.closest('tr, [data-scope], form, .hsn-scope');
      const sel = scope?.querySelector('select.ql-gst, [data-field="gst_rate"] select');
      if (sel && b.dataset.rate !== '') sel.value = b.dataset.rate;
      input.dispatchEvent(new Event('input', { bubbles: true })); sel?.dispatchEvent(new Event('input', { bubbles: true }));
      close(); return;
    }
    if (!e.target.closest('.hsn-pick')) close();
  });
}

/** Markup for a code input with dropdown. */
export const hsnInput = (value = '', { cls = '', kind = '', id = '', placeholder = 'HSN / SAC — search' } = {}) =>
  `<span class="hsn-pick"><input ${id ? `id="${id}"` : ''} class="${cls}" data-hsn="${kind}" value="${esc(value || '')}" placeholder="${esc(placeholder)}" autocomplete="off" inputmode="search" maxlength="60"></span>`;

/** Rate select. */
export const gstSelect = (value, { cls = 'ql-gst', id = '', none = 'No GST' } = {}) =>
  `<select ${id ? `id="${id}"` : ''} class="${cls}"><option value="">${esc(none)}</option>${GST_RATES.map((r) => `<option value="${r}" ${value !== '' && value != null && Number(value) === r ? 'selected' : ''}>${r}%</option>`).join('')}</select>`;

/** A typed code: digits only, 4–8 long. Returns '' for empty, throws for invalid. */
export function cleanCode(v, label = 'HSN / SAC code') {
  const s = String(v || '').replace(/\s+/g, '');
  if (!s) return '';
  if (!/^\d{4,8}$/.test(s)) throw new Error(`${label} must be 4 to 8 digits (got “${v}”)`);
  return s;
}
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/**
 * Printed bill table: items with HSN / SAC, taxable value and GST, then
 * discount, CGST + SGST or IGST, and the total.
 * total: the authoritative total from the database, if known.
 */
export function billTableHTML({ items = [], discount_paise = 0, mode = 'none', supplyState = '', homeState = '', currency = 'INR', totalLabel = 'Total', total = null }) {
  const b = gstBreakup({ items, discount_paise, mode, supplyState, homeState });
  const gst = mode !== 'none'; const codes = gst || items.some((i) => i.hsn);
  const cols = 2 + (codes ? 1 : 0) + (gst ? 2 : 0);
  const m = (v) => money(v, currency);
  const row = (l, v) => `<tr class="sum"><td colspan="${cols - 1}">${l}</td><td class="right">${v}</td></tr>`;
  const sumRow = (l, v, strong) => (strong ? row(`<strong>${l}</strong>`, `<strong>${m(v)}</strong>`) : row(l, m(v)));
  const lines = b.lines.map((l) => `<tr><td>${esc(l.description || l.title || l.label || '')}${l.qty && l.qty !== 1 ? ` <span class="muted">× ${esc(l.qty)}</span>` : ''}</td>
    ${codes ? `<td>${esc(l.hsn || '—')}</td>` : ''}
    ${gst ? `<td class="right">${m(l.taxable)}</td><td class="right">${l.rate != null ? `${l.rate}%<br><span class="muted">${m(l.tax)}</span>` : '—'}</td>` : ''}
    <td class="right">${m(Number(l.amount_paise ?? l.price_paise) || 0)}</td></tr>`).join('');
  let foot = '';
  if (discount_paise) foot += row('Discount', '− ' + m(discount_paise));
  if (gst) {
    foot += sumRow(mode === 'inclusive' ? 'Taxable value (GST included in the prices above)' : 'Taxable value', b.taxable);
    foot += b.inter ? sumRow('IGST', b.igst) : sumRow('CGST', b.cgst) + sumRow('SGST', b.sgst);
  }
  foot += sumRow(totalLabel, total ?? b.total, true);
  return `<div class="table-wrap"><table class="data bill mt-1"><thead><tr><th>Description</th>${codes ? '<th>HSN / SAC</th>' : ''}${gst ? '<th class="right">Taxable</th><th class="right">GST</th>' : ''}<th class="right">Amount</th></tr></thead>
    <tbody>${lines}${foot}</tbody></table></div>`;
}

/** The "From" block: name, address, GSTIN, PAN, state, support contacts. */
export function sellerHTML(site, tax = {}, sup = null) {
  return [`${esc(tax.legal_name || site.name)}${!tax.legal_name && site.expansion ? ' — ' + esc(site.expansion) : ''}`, esc(site.address || ''),
    tax.gstin ? `GSTIN ${esc(tax.gstin)}` : '', tax.pan ? `PAN ${esc(tax.pan)}` : '', tax.state ? `State ${esc(stateLabel(tax.state))}` : '',
    sup ? esc(sup.phone) : '', ...(sup ? sup.emails.map(esc) : [])].filter(Boolean).join('<br>');
}
