// Prepare an n8n import using the same ignored contact file as the La Creme page.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const contactPath = path.join(root, 'catalogue', 'websites', 'business-landing-page', 'template',
  'public', 'assets', 'demos', 'lacreme', 'contact.json');
const templatePath = path.join(root, 'catalogue', 'automations', 'notify-business-owner',
  'notify-business-owner.workflow.json');
const outputPath = path.join(root, '.lacreme-demo', 'notify-business-owner.configured.workflow.json');
const marker = 'const LACREME_CONTACT = null;';

function validateContact(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Contact configuration must be a JSON object.');
  }
  for (const key of ['ownerName', 'greetingName', 'upiPayee']) {
    if (typeof value[key] !== 'string' || !value[key].trim()) {
      throw new Error(`Contact configuration requires a non-empty ${key}.`);
    }
  }
  if (typeof value.upiNumber !== 'string' || !/^\d{10}$/.test(value.upiNumber)) {
    throw new Error('Contact configuration requires a 10-digit upiNumber.');
  }
  if (typeof value.whatsappNumber !== 'string' || !/^[1-9]\d{6,14}$/.test(value.whatsappNumber)) {
    throw new Error('Contact configuration requires a digits-only whatsappNumber with country code.');
  }
  return {
    ownerName: value.ownerName.trim(),
    greetingName: value.greetingName.trim(),
    upiNumber: value.upiNumber,
    upiPayee: value.upiPayee.trim(),
    whatsappNumber: value.whatsappNumber
  };
}

function configureWorkflow(template, contact) {
  const configured = structuredClone(template);
  const node = configured.nodes.find((entry) => entry.name === 'Validate and render');
  const code = node?.parameters?.jsCode;
  if (typeof code !== 'string' || code.split(marker).length !== 2) {
    throw new Error('Workflow template is missing its unique La Creme contact marker.');
  }
  node.parameters.jsCode = code.replace(marker, () => `const LACREME_CONTACT = ${JSON.stringify(validateContact(contact))};`);
  return configured;
}

function main(args) {
  if (args.some((arg) => arg !== '--force') || args.length > 1) {
    throw new Error('Usage: node tools\\prepare-lacreme-demo.js [--force]');
  }
  const contact = JSON.parse(fs.readFileSync(contactPath, 'utf8').replace(/^\uFEFF/, ''));
  const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
  const configured = configureWorkflow(template, contact);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(configured, null, 2)}\n`, {
    flag: args.includes('--force') ? 'w' : 'wx'
  });
  console.log('Prepared the ignored .lacreme-demo workflow for import; La Creme remains in live mode.');
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { configureWorkflow, validateContact };
