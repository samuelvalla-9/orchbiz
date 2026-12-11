// Behaviour checks for n8n Code-node logic with mocked n8n globals (Node built-ins only, no npm).
// Run from the repo root: node tools/workflow-tests/code-nodes.test.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { configureWorkflow } = require('../prepare-lacreme-demo');
const root = process.argv[2] || path.resolve(__dirname, '..', '..');
const load = d => JSON.parse(fs.readFileSync(path.join(root, 'catalogue', 'automations', d, d + '.workflow.json'), 'utf8'));
const node = (wf, name) => wf.nodes.find(n => n.name === name).parameters.jsCode;
const runAll = (js, items, staticData, cfgPatch) => {
  const src = cfgPatch ? cfgPatch(js) : js;
  return new Function('$input', '$getWorkflowStaticData', src)({ all: () => items.map(j => ({ json: j })) }, () => staticData);
};
const runEach = (js, inputJson, refs) =>
  new Function('$input', '$', js)({ item: { json: inputJson } }, n => ({ item: { json: refs[n] } })).json;

const cle = load('classify-enquiry');
const dfu = load('draft-follow-up');
const event = { event: 'lead.created', eventId: 'e1', tenantId: 't', tenantName: 'T', leadId: 'l1',
  lead: { fields: { full_name: 'Asha', message: 'Is there a demo class this Saturday?', course_interest: 'Example Service A' } } };
const consent = js => js.replace('aiDataConsent: false', 'aiDataConsent: true');

// Prepare classification: consent off -> pending path; duplicate ignored; consent on -> LLM request.
let sd = {};
let out = runAll(node(cle, 'Prepare classification'), [{ body: event }], sd);
assert.strictEqual(out[0].json.callLlm, false);
assert.strictEqual(out[0].json.reason, 'no-ai-data-consent');
out = runAll(node(cle, 'Prepare classification'), [{ body: event }], sd);
assert.strictEqual(out[0].json.action, 'ignore');
out = runAll(node(cle, 'Prepare classification'), [{ body: { ...event, eventId: 'e2' } }], {}, consent);
const ctx = out[0].json;
assert.strictEqual(ctx.callLlm, true);
assert.ok(ctx.llmRequest.messages[0].content.includes('demo-request'));

const v = (resp, c = ctx) => runEach(node(cle, 'Validate labels'), resp, { 'Prepare classification': c });
const llm = obj => ({ choices: [{ message: { content: JSON.stringify(obj) } }] });
// CLE-01
let r = v(llm({ intent: 'demo-request', urgency: 'high', serviceInterest: 'Example Service A', confidence: 0.9 }));
assert.deepStrictEqual(r.classification, { status: 'classified', intent: 'demo-request', urgency: 'high', serviceInterest: 'Example Service A', confidence: 0.9 });
// CLE-02
r = v(llm({ intent: 'discount', urgency: 'asap', serviceInterest: 'Made up', confidence: 0.95 }));
assert.strictEqual(r.classification.status, 'needs-review');
assert.strictEqual(r.classification.intent, 'other');
assert.strictEqual(r.classification.serviceInterest, 'unknown');
r = v(llm({ intent: 'pricing', urgency: 'low', serviceInterest: 'unknown', confidence: 0.3 }));
assert.strictEqual(r.classification.intent, 'other');
assert.strictEqual(r.classification.status, 'needs-review');
// CLE-03
r = v({ error: { message: 'timeout of 20000ms exceeded' } });
assert.deepStrictEqual(r.classification, { status: 'pending' });
r = v({ choices: [{ message: { content: 'not json' } }] });
assert.strictEqual(r.classification.status, 'pending');
r = v(out[0].json, { ...ctx, callLlm: false, reason: 'no-ai-data-consent' });
assert.strictEqual(r.classification.status, 'pending');
assert.strictEqual(r.shouldDraft, true);
r = v(out[0].json, { ...ctx, callLlm: false, reason: 'no-ai-data-consent', config: { ...ctx.config, draftOnPending: false } });
assert.strictEqual(r.shouldDraft, false);

// Tenant-specific domain-agnostic categories via event.allowedIntents
const customEvent = { ...event, eventId: 'e3', allowedIntents: ['appointment', 'quote', 'other'] };
const customCtx = runAll(node(cle, 'Prepare classification'), [{ body: customEvent }], {}, consent)[0].json;
assert.ok(customCtx.llmRequest.messages[0].content.includes('appointment'));
assert.ok(!customCtx.llmRequest.messages[0].content.includes('enrolment'));
r = v(llm({ intent: 'appointment', urgency: 'normal', serviceInterest: 'Example Service A', confidence: 0.9 }), customCtx);
assert.strictEqual(r.classification.status, 'classified');
assert.strictEqual(r.classification.intent, 'appointment');
r = v(llm({ intent: 'enrolment', urgency: 'normal', serviceInterest: 'Example Service A', confidence: 0.9 }), customCtx);
assert.strictEqual(r.classification.status, 'needs-review');
assert.strictEqual(r.classification.intent, 'other');

// draft-follow-up
const classified = { event: 'lead.classified', eventId: 'e1', tenantId: 't', leadId: 'l1', fields: event.lead.fields,
  classification: { status: 'classified', intent: 'demo-request', urgency: 'high', serviceInterest: 'Example Service A', confidence: 0.9 } };
// DFU-03
assert.throws(() => runAll(node(dfu, 'Prepare draft'), [{ body: classified }], {}, js => js.replace('autoSend: false,', 'autoSend: true,')), /DFU-03/);
// DFU-01 template path
out = runAll(node(dfu, 'Prepare draft'), [{ body: classified }], {});
const dctx = out[0].json;
assert.strictEqual(dctx.callLlm, false);
assert.ok(dctx.template.body.startsWith('Hello Asha'));
assert.ok(dctx.template.subject.includes('Example Business'));
const choose = (resp, c) => runEach(node(dfu, 'Choose draft'), resp, { 'Prepare draft': c });
r = choose(dctx, dctx);
assert.strictEqual(r.draft.source, 'template');
// DFU no-AI pending classification fallback -> template 'other'
const pendingClassified = { event: 'lead.classified', eventId: 'e-pending', tenantId: 't', tenantName: 'Harborview Dental',
  leadId: 'l2', fields: event.lead.fields, classification: { status: 'pending' } };
const pctx = runAll(node(dfu, 'Prepare draft'), [{ body: pendingClassified }], {})[0].json;
assert.strictEqual(pctx.action, 'draft');
assert.strictEqual(pctx.callLlm, false);
assert.ok(pctx.template.subject.includes('Harborview Dental'));
assert.strictEqual(choose(pctx, pctx).draft.source, 'template');
// DFU direct lead.created trigger (without classify-enquiry) -> template 'other'
const directCtx = runAll(node(dfu, 'Prepare draft'), [{ body: { ...event, eventId: 'e-direct', tenantName: 'Kiln & Crumb' } }], {})[0].json;
assert.strictEqual(directCtx.action, 'draft');
assert.strictEqual(directCtx.callLlm, false);
assert.ok(directCtx.template.subject.includes('Kiln & Crumb'));
assert.ok(directCtx.template.body.startsWith('Hello Asha'));
// DFU-02 LLM output with forbidden claim falls back to template
const llmCtx = { ...dctx, callLlm: true };
r = choose({ choices: [{ message: { content: 'Hello Asha, selection is guaranteed!' } }] }, llmCtx);
assert.strictEqual(r.draft.source, 'template');
assert.strictEqual(r.draft.body, dctx.template.body);
r = choose({ choices: [{ message: { content: 'Hello Asha, thanks for asking about Saturday.' } }] }, llmCtx);
assert.strictEqual(r.draft.source, 'llm');
r = choose({ error: { message: 'timeout' } }, llmCtx);
assert.strictEqual(r.draft.source, 'template');

// notify-business-owner: generic tenant stays dry-run; lacreme sends live branded HTML email + appends Google Sheet row
const nbo = load('notify-business-owner');
let nboSd = {};
let nboOut = runAll(node(nbo, 'Validate and render'), [{ body: event }], nboSd);
assert.strictEqual(nboOut[0].json.action, 'log-only');
assert.strictEqual(nboOut[0].json.mode, 'dry-run');
assert.strictEqual(nboOut[0].json.appendToSheet, false);

const laCremeEvent = {
  event: 'lead.created',
  eventId: 'e-lc-1',
  occurredAt: '2026-12-07T17:15:00Z',
  tenantId: 'lacreme',
  tenantName: 'La Crème by Demo Baker',
  leadId: 'lead-lc-001',
  lead: {
    sourcePage: '/lacreme',
    receivedAt: '2026-12-07T17:15:00Z',
    fields: {
      order_id: 'LC-20261208-4821',
      full_name: 'Riya <Sharma>',
      email: 'riya@example.test',
      phone: '+91 98765 43210',
      fulfilment_type: 'Third-Party Courier Delivery',
      delivery_date: '2026-12-08',
      delivery_slot: '4:00 PM – 6:00 PM',
      delivery_date_slot: 'Tue, 08 Dec 2026 · 4:00 PM – 6:00 PM',
      items: ['Signature Tasting Box × 1 (₹1,250)', 'The Brookie × 1 (₹850)'],
      items_summary: 'Signature Tasting Box × 1 (₹1,250), The Brookie × 1 (₹850)',
      items_json: JSON.stringify([
        { id: 'signature-tasting-box', name: 'Signature Tasting Box', qty: 1, unitPrice: 1250, lineTotal: 1250 },
        { id: 'the-brookie', name: 'The Brookie', qty: 1, unitPrice: 850, lineTotal: 850 }
      ]),
      total_inr: 2100,
      maps_link: 'https://maps.app.goo.gl/vizagdemo',
      flat_floor_landmark: 'Flat 302, 3rd Floor, Sea View Apts',
      gift_note: 'Happy Birthday & Warmest Wishes!'
    }
  }
};
const demoContact = {
  ownerName: 'Demo Baker',
  greetingName: 'Baker',
  upiNumber: '0000000000',
  upiPayee: 'Example Payee',
  whatsappNumber: '910000000000'
};
const missingContactState = {};
assert.throws(() => runAll(node(nbo, 'Validate and render'), [{ body: laCremeEvent }], missingContactState),
  /contact details are missing or invalid/);
assert.deepStrictEqual(missingContactState.eventIds, []);
assert.throws(() => configureWorkflow(nbo, { ...demoContact, upiNumber: 'invalid' }), /10-digit upiNumber/);
assert.throws(() => configureWorkflow(nbo, { ...demoContact, whatsappNumber: 'invalid' }), /whatsappNumber/);
const configuredNbo = configureWorkflow(nbo, demoContact);
nboOut = runAll(node(configuredNbo, 'Validate and render'), [{ body: laCremeEvent }], nboSd);
const lcMsg = nboOut[0].json;
assert.strictEqual(lcMsg.action, 'send');
assert.strictEqual(lcMsg.mode, 'live');
assert.strictEqual(lcMsg.appendToSheet, true);
assert.strictEqual(lcMsg.sheetType, 'daily-orders');
assert.strictEqual(lcMsg.sendOwnerAlert, false);
assert.strictEqual(lcMsg.to, 'riya@example.test');
assert.ok(lcMsg.subject.includes('LC-20261208-4821'));
assert.ok(lcMsg.subject.includes('₹2,100'));
assert.ok(lcMsg.html.includes('#0B3B24'));
assert.ok(lcMsg.html.includes('#D4AF37'));
assert.ok(lcMsg.html.includes(demoContact.upiNumber));
assert.ok(lcMsg.html.includes(demoContact.upiPayee));
assert.ok(lcMsg.html.includes('By Demo Baker'));
assert.ok(lcMsg.html.includes('Riya &lt;Sharma&gt;'));
assert.ok(!lcMsg.html.includes('Riya <Sharma>'));
assert.ok(lcMsg.html.includes('third-party courier apps'));
assert.ok(lcMsg.html.includes('per km'));
assert.ok(lcMsg.html.includes('tracking link upon dispatch'));
assert.ok(lcMsg.html.includes('is correct.'));
assert.ok(!lcMsg.html.includes('—') && !lcMsg.html.includes('&mdash;'));
assert.ok(!lcMsg.html.includes('Christmas'));
assert.ok(!lcMsg.html.includes('already pre-filled'));
assert.ok(!lcMsg.text.includes('—'));
assert.ok(!lcMsg.text.includes('CHRISTMAS'));
assert.ok(lcMsg.text.includes('is correct.'));
assert.ok(lcMsg.whatsappUrl.startsWith(`https://wa.me/${demoContact.whatsappNumber}?text=`));
const waDecoded = decodeURIComponent(lcMsg.whatsappUrl.split('?text=')[1]);
assert.ok(waDecoded.includes('Hi Baker!'));
assert.ok(waDecoded.includes('LC-20261208-4821'));
assert.ok(waDecoded.includes('Riya <Sharma>'));
assert.ok(waDecoded.includes('Signature Tasting Box'));
assert.ok(waDecoded.includes('₹2,100'));
assert.ok(waDecoded.includes('https://maps.app.goo.gl/vizagdemo'));
assert.deepStrictEqual(Object.keys(lcMsg.sheetRow), [
  'Order ID',
  'Created At',
  'Delivery Date & Slot',
  'Customer Name',
  'Phone',
  'Items',
  'Total',
  'Gift Note',
  'Maps Link',
  'Floor Details',
  'Payment Status'
]);
assert.strictEqual(lcMsg.sheetRow['Order ID'], 'LC-20261208-4821');
assert.strictEqual(lcMsg.sheetRow['Phone'], "'+91 98765 43210");
assert.strictEqual(lcMsg.sheetRow['Items'], 'Signature Tasting Box × 1 (₹1,250), The Brookie × 1 (₹850)');
assert.strictEqual(lcMsg.sheetRow['Total'], '₹2,100');
assert.strictEqual(lcMsg.sheetRow['Payment Status'], 'Pending Screenshot');
assert.strictEqual(lcMsg.sheetRow['Maps Link'], 'https://maps.app.goo.gl/vizagdemo');
assert.strictEqual(lcMsg.sheetRow['Floor Details'], 'Flat 302, 3rd Floor, Sea View Apts');

// Duplicate eventId ignored cleanly
nboOut = runAll(node(configuredNbo, 'Validate and render'), [{ body: laCremeEvent }], nboSd);
assert.strictEqual(nboOut[0].json.action, 'duplicate-ignored');
assert.strictEqual(nboOut[0].json.appendToSheet, false);

const escapedNbo = configureWorkflow(nbo, { ...demoContact, ownerName: 'Demo $& <Baker>' });
const escapedMsg = runAll(node(escapedNbo, 'Validate and render'), [{ body: laCremeEvent }], {})[0].json;
assert.ok(escapedMsg.html.includes('Demo $&amp; &lt;Baker&gt;'));
assert.ok(!escapedMsg.html.includes('Demo $& <Baker>'));

// Order instructions and saved address label
const instrEvent = {
  ...laCremeEvent,
  eventId: 'e-lc-instr',
  lead: {
    ...laCremeEvent.lead,
    fields: {
      ...laCremeEvent.lead.fields,
      address_label: 'Home',
      order_instructions: 'Less sweet, keep ribbon separate'
    }
  }
};
const instrMsg = runAll(node(configuredNbo, 'Validate and render'), [{ body: instrEvent }], {})[0].json;
assert.ok(instrMsg.subject.includes('₹2,100'));
assert.ok(instrMsg.html.includes('Less sweet, keep ribbon separate'));
assert.ok(instrMsg.html.includes('[Home] Flat 302'));
assert.strictEqual(instrMsg.sheetRow['Total'], '₹2,100');
assert.ok(instrMsg.sheetRow['Gift Note'].includes('Instructions: Less sweet, keep ribbon separate'));
assert.strictEqual(instrMsg.sheetRow['Maps Link'], 'https://maps.app.goo.gl/vizagdemo');
assert.strictEqual(instrMsg.sheetRow['Floor Details'], '[Home] Flat 302, 3rd Floor, Sea View Apts');
const instrWaDecoded = decodeURIComponent(instrMsg.whatsappUrl.split('?text=')[1]);
assert.ok(instrWaDecoded.includes('Instructions: Less sweet, keep ribbon separate'));

// Self pick-up puts Self Pick-Up in Maps Link and '-' in Floor Details
const pickupEvent = {
  ...laCremeEvent,
  eventId: 'e-lc-pickup',
  lead: {
    ...laCremeEvent.lead,
    fields: {
      ...laCremeEvent.lead.fields,
      fulfilment_type: 'Self Pick-Up / Arrange Your Own Delivery',
      maps_link: '',
      flat_floor_landmark: ''
    }
  }
};
const pickupMsg = runAll(node(configuredNbo, 'Validate and render'), [{ body: pickupEvent }], {})[0].json;
assert.strictEqual(pickupMsg.sheetRow['Maps Link'], 'Self Pick-Up / Own Delivery');
assert.strictEqual(pickupMsg.sheetRow['Floor Details'], '-');

// Custom Celebration Cake enquiry -> dedicated email (no UPI ask) + 2nd Google Sheet tab row
const customCakeEvent = {
  event: 'lead.created',
  eventId: 'e-lc-custom-1',
  occurredAt: '2026-12-08T18:30:00Z',
  tenantId: 'lacreme',
  tenantName: 'La Crème by Demo Baker',
  leadId: 'lead-lcc-001',
  lead: {
    sourcePage: '/lacreme',
    receivedAt: '2026-12-08T18:30:00Z',
    fields: {
      order_type: 'custom-cake',
      order_id: 'LCC-20261220-7741',
      full_name: 'Priya <Nair>',
      email: 'priya@example.test',
      phone: '+91 98765 11111',
      fulfilment_type: 'Self Pick-Up / Arrange Your Own Delivery',
      delivery_date: '2026-12-20',
      delivery_slot: '4:00 PM – 6:00 PM',
      delivery_date_slot: 'Sun, 20 Dec 2026 · 4:00 PM – 6:00 PM',
      items_summary: 'Custom Cake Enquiry · Wedding / Engagement · 2 Tiers · 2 kg (Serves ~18-22) · Belgian Dark Chocolate',
      total_inr: 0,
      occasion: 'Wedding / Engagement',
      cake_tiers: '2 Tiers',
      cake_weight: '2 kg (Serves ~18-22)',
      cake_flavour: 'Belgian Dark Chocolate',
      dietary_preference: 'Eggless (100% Vegetarian)',
      cake_message: 'Forever & Always',
      design_description: 'Ivory & gold buttercream <minimal> florals',
      budget_range: '₹3,500 - ₹6,000',
      reference_link: 'https://www.instagram.com/p/demo123'
    }
  }
};
const ccMsg = runAll(node(configuredNbo, 'Validate and render'), [{ body: customCakeEvent }], {})[0].json;
assert.strictEqual(ccMsg.action, 'send');
assert.strictEqual(ccMsg.mode, 'live');
assert.strictEqual(ccMsg.appendToSheet, true);
assert.strictEqual(ccMsg.sheetType, 'custom-cake');
assert.strictEqual(ccMsg.to, 'priya@example.test');
assert.ok(ccMsg.subject.includes('LCC-20261220-7741'));
assert.ok(ccMsg.subject.includes('Wedding / Engagement'));
assert.ok(ccMsg.html.includes('#0B3B24'));
assert.ok(ccMsg.html.includes('#D4AF37'));
assert.ok(ccMsg.html.includes('Custom Cake Enquiry Received'));
assert.ok(ccMsg.html.includes('No payment is needed right now.'));
assert.ok(ccMsg.html.includes('Share Cake Reference Photos on WhatsApp'));
assert.ok(ccMsg.html.includes('Priya &lt;Nair&gt;'));
assert.ok(ccMsg.html.includes('&lt;minimal&gt;'));
assert.ok(!ccMsg.html.includes('Pay via UPI'));
assert.ok(!ccMsg.html.includes(demoContact.upiPayee));
assert.ok(!ccMsg.html.includes('—') && !ccMsg.html.includes('&mdash;'));
assert.ok(!ccMsg.html.includes('Christmas'));
assert.ok(!ccMsg.text.includes('PAYMENT INSTRUCTIONS'));
assert.ok(!ccMsg.text.includes(demoContact.upiPayee));
assert.ok(!ccMsg.text.includes('—'));
assert.ok(!ccMsg.text.includes('CHRISTMAS'));
const ccWaDecoded = decodeURIComponent(ccMsg.whatsappUrl.split('?text=')[1]);
assert.ok(ccWaDecoded.includes('LCC-20261220-7741'));
assert.ok(ccWaDecoded.includes('Wedding / Engagement'));
assert.ok(ccWaDecoded.includes('2 Tiers'));
assert.deepStrictEqual(Object.keys(ccMsg.customSheetRow), [
  'Enquiry ID',
  'Created At',
  'Event Date & Slot',
  'Customer Name',
  'Phone',
  'Occasion & Cake Specs',
  'Flavour & Dietary',
  'Message & Design Details',
  'Budget & Ref Link',
  'Quoted Price (₹)',
  'Status'
]);
assert.strictEqual(ccMsg.customSheetRow['Enquiry ID'], 'LCC-20261220-7741');
assert.strictEqual(ccMsg.customSheetRow['Phone'], "'+91 98765 11111");
assert.strictEqual(ccMsg.customSheetRow['Quoted Price (₹)'], 'Pending Quote');
assert.strictEqual(ccMsg.customSheetRow['Status'], 'New Enquiry');
assert.strictEqual(ccMsg.sendOwnerAlert, false);

// Owner alert email fires for Custom Cake Enquiries when ownerAlertEmail is configured
const ccOwnerMsg = runAll(
  node(configuredNbo, 'Validate and render'),
  [{ body: { ...customCakeEvent, eventId: 'e-lc-custom-owner-alert' } }],
  {},
  js => js.replace("ownerAlertEmail: ''", "ownerAlertEmail: 'owner@example.test'")
)[0].json;
assert.strictEqual(ccOwnerMsg.sendOwnerAlert, true);
assert.strictEqual(ccOwnerMsg.ownerAlertTo, 'owner@example.test');
assert.ok(ccOwnerMsg.ownerAlertSubject.includes('[Action Needed]'));
assert.ok(ccOwnerMsg.ownerAlertSubject.includes('LCC-20261220-7741'));
assert.ok(ccOwnerMsg.ownerAlertHtml.includes('#0B3B24'));
assert.ok(ccOwnerMsg.ownerAlertHtml.includes('#D4AF37'));
assert.ok(ccOwnerMsg.ownerAlertHtml.includes('Priya &lt;Nair&gt;'));
assert.ok(ccOwnerMsg.ownerAlertHtml.includes('Reply to Customer on WhatsApp'));
assert.ok(!ccOwnerMsg.ownerAlertHtml.includes('—') && !ccOwnerMsg.ownerAlertHtml.includes('&mdash;'));
assert.ok(!ccOwnerMsg.ownerAlertHtml.includes('Christmas'));
assert.ok(ccOwnerMsg.customerReplyWhatsappUrl.startsWith('https://wa.me/919876511111?text='));
assert.ok(nbo.nodes.some((n) => n.name === 'Custom Cake Enquiry?'));
assert.ok(nbo.nodes.some((n) => n.name === 'Append to Custom Cake Enquiries'));
assert.ok(nbo.nodes.some((n) => n.name === 'Send Owner Custom Cake Alert?'));
assert.ok(nbo.nodes.some((n) => n.name === 'Email Owner Alert (SMTP)'));
const dailySheetNode = nbo.nodes.find((n) => n.name === 'Append to La Crème Daily Orders');
assert.deepStrictEqual(Object.keys(dailySheetNode.parameters.columns.value), [
  'Order ID',
  'Created At',
  'Delivery Date & Slot',
  'Customer Name',
  'Phone',
  'Items',
  'Total',
  'Gift Note',
  'Maps Link',
  'Floor Details',
  'Payment Status'
]);
assert.deepStrictEqual(dailySheetNode.parameters.columns.schema.map((col) => col.id), [
  'Order ID',
  'Created At',
  'Delivery Date & Slot',
  'Customer Name',
  'Phone',
  'Items',
  'Total',
  'Gift Note',
  'Maps Link',
  'Floor Details',
  'Payment Status'
]);

console.log('PASS workflow code-node checks (CLE-01/02/03, DFU-01/02/03, NBO La Crème daily orders + custom cake enquiries + owner alert)');
