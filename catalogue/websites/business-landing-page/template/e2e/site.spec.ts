import { expect, test, type Page } from '@playwright/test';
import * as axe from 'axe-core';

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(async () => {
    const axeRuntime = (window as Window & {
      axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; help: string }[] }> };
    }).axe;
    return axeRuntime.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
  });
  expect(results.violations).toEqual([]);
}

test('renders the fictional public site and booking fallback without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A fictional learning studio demo');
  await expect(page.getByRole('heading', { name: 'Foundation learning (demo)' })).toBeVisible();
  await expect(page.locator('.site-shell')).toHaveAttribute('data-layout', 'editorial');
  await expect(page.getByRole('link', { name: 'Open booking page' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});

test('switches across all three fictional niches and layout presets without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await page.getByRole('button', { name: /Harborview Dental/i }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Calm, preventive dental care for the neighborhood');
  await expect(page.locator('.site-shell')).toHaveAttribute('data-layout', 'modern-clean');
  await expect(page.getByRole('link', { name: /Open booking page/i })).toBeVisible();
  await expect(page.getByLabel('Appointment type')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Quick contact actions' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Quick contact actions' }).getByRole('link', { name: 'Call' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Quick contact actions' }).getByRole('link', { name: /Directions/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);

  await page.getByRole('button', { name: /Kiln & Crumb Bakery/i }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Small-batch sourdough & neighborhood catering');
  await expect(page.locator('.site-shell')).toHaveAttribute('data-layout', 'bold-local');
  await expect(page.getByRole('link', { name: /Open booking page/i })).toHaveCount(0);
  await expect(page.getByLabel('What are you ordering?')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Quick contact actions' }).getByRole('link', { name: /WhatsApp/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);

  // Exercise Kiln & Crumb's zero-backend mailto-fallback mode
  await page.getByLabel('Your name').fill('Sam Sample');
  await page.getByLabel('Email address').fill('sam@example.test');
  await page.getByLabel('What are you ordering?').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Send order enquiry' }).click();
  await expect(page.getByRole('link', { name: 'Open email draft' })).toBeVisible();
});

test('rejects invalid form values in the browser without posting', async ({ page }) => {
  let postCount = 0;
  await page.route('**/api/leads', async (route) => {
    postCount += 1;
    await route.fulfill({ status: 201, json: { leadId: 'unexpected' } });
  });
  await page.goto('/');

  await page.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(page.getByText('Your name is required.')).toBeVisible();
  await page.getByLabel('Your name').fill('Sam Sample');
  await page.getByLabel('Email address').fill('not-an-email');
  await page.getByLabel('Phone number').fill('5550100');
  await page.getByLabel('What would you like to ask about?').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Send enquiry' }).click();

  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  expect(postCount).toBe(0);
});

test('submits the documented payload and reports success', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | undefined;
  await page.route('**/api/leads', async (route) => {
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 201, json: { leadId: 'fictional-test-lead', duplicate: false } });
  });
  await page.goto('/');
  await page.getByLabel('Your name').fill('Sam Sample');
  await page.getByLabel('Email address').fill('sam@example.test');
  await page.getByLabel('Phone number').fill('5550100');
  await page.getByLabel('What would you like to ask about?').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Send enquiry' }).click();

  await expect(page.getByRole('status')).toContainText('demonstration enquiry has been received');
  expect(submittedPayload).toMatchObject({
    tenantId: 'example-learning-studio',
    sourcePage: '/',
    fields: {
      full_name: 'Sam Sample',
      email: 'sam@example.test',
      phone: '5550100',
      course_interest: 'Foundation learning (fictional demo)',
      _hp: ''
    }
  });
  expect(submittedPayload?.submittedAt).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));
  await expect(page.getByLabel('Your name')).toHaveValue('');
});

test('shows API rejection without claiming success', async ({ page }) => {
  await page.route('**/api/leads', (route) =>
    route.fulfill({ status: 429, json: { error: 'rate_limited' } }));
  await page.goto('/');
  await page.getByLabel('Your name').fill('Sam Sample');
  await page.getByLabel('Email address').fill('sam@example.test');
  await page.getByLabel('Phone number').fill('5550100');
  await page.getByLabel('What would you like to ask about?').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Send enquiry' }).click();

  await expect(page.getByRole('alert')).toContainText('too many attempts');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('has no axe WCAG 2.1 A/AA violations across all three fictional demos', async ({ page }) => {
  for (const slug of ['example-learning-studio', 'harborview-dental-demo', 'kiln-and-crumb-demo']) {
    await page.goto(`/?demo=${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
  }
});

test('renders La Crème /lacreme pre-order page cleanly on mobile with zero axe violations and submits end-to-end', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | undefined;
  let savedKitchenState: Record<string, unknown> = {
    configured: false,
    dateItemCaps: {},
    bookedByDateItem: {},
    menuItems: []
  };
  await page.route('**/assets/demos/lacreme/contact.json', (route) =>
    route.fulfill({ json: {
      ownerName: 'Demo Baker',
      greetingName: 'Baker',
      upiNumber: '0000000000',
      upiPayee: 'Example Payee',
      whatsappNumber: '910000000000'
    } }));
  await page.route('**/api/tenants/lacreme/kitchen/verify', async (route) => {
    const passcode = route.request().headers()['x-kitchen-passcode'];
    if (passcode === 'owner-test-pin') {
      await route.fulfill({ status: 200, json: { authenticated: true } });
    } else {
      await route.fulfill({ status: 401, json: { error: 'invalid_passcode' } });
    }
  });
  await page.route('**/api/tenants/lacreme/kitchen', async (route) => {
    if (route.request().method() === 'PUT') {
      const passcode = route.request().headers()['x-kitchen-passcode'];
      if (passcode !== 'owner-test-pin') {
        await route.fulfill({ status: 401, json: { error: 'invalid_passcode' } });
        return;
      }
      savedKitchenState = { configured: true, ...(route.request().postDataJSON() as Record<string, unknown>) };
      await route.fulfill({ status: 200, json: savedKitchenState });
      return;
    }
    await route.fulfill({ status: 200, json: savedKitchenState });
  });
  await page.route('**/api/leads', async (route) => {
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 201, json: { leadId: 'lacreme-demo-lead', tenantId: 'lacreme', duplicate: false } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/lacreme');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Reserve Tomorrow’s Fresh Bake');
  await expect(page.getByRole('button', { name: 'Owner Kitchen Controls' })).toHaveCount(0);
  await expect(page.getByText('31 bakes left across 5 items for tomorrow')).toBeVisible();
  await expect(page.getByText('8 of 8 left for tomorrow')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sold Out' })).toBeDisabled();
  await expect(page.getByText('Savings Corner')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await expectNoAxeViolations(page);

  // Exercise passcode-protected Owner Kitchen Controls at /lacreme/kitchen with zero axe violations
  await page.goto('/lacreme/kitchen');
  await expect(page.getByRole('heading', { name: 'Sign In to Kitchen Controls' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Per-Item Daily Caps & Pre-Order Menu' })).toHaveCount(0);
  await expectNoAxeViolations(page);

  await page.getByLabel('Owner Passcode').fill('owner-test-pin');
  await page.getByRole('button', { name: 'Unlock Kitchen Controls' }).click();
  await expect(page.getByRole('heading', { name: 'Per-Item Daily Caps & Pre-Order Menu' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cap Full/i })).toHaveCount(0);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Increase default daily cap for The Brookie' }).click();
  await page.getByRole('button', { name: 'Edit The Brookie' }).click();
  await expectNoAxeViolations(page);
  await page.locator('#kc-edit-desc-the-brookie').fill('Updated Belgian chocolate brownie & cookie combo.');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await page.getByRole('button', { name: '← View Customer Page' }).click();
  await expect(page.getByText('9 of 9 left for tomorrow')).toBeVisible();
  await expect(page.getByText('Updated Belgian chocolate brownie & cookie combo.')).toBeVisible();
  await expect(page.getByText('32 bakes left across 5 items for tomorrow')).toBeVisible();

  // Exercise Custom Celebration Cake enquiry flow on mobile with zero overflow & zero axe violations
  await page.getByRole('button', { name: 'Custom Cakes' }).click();
  await expect(page.getByRole('heading', { name: 'Request a Custom Cake' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await expectNoAxeViolations(page);
  await page.locator('#cc-occasion').selectOption('Birthday');
  await page.locator('#cc-tiers').selectOption('2 Tiers');
  await page.locator('#cc-weight').selectOption('2 kg (Serves ~18-22)');
  await page.locator('#cc-design').fill('Pastel floral 2-tier birthday cake with subtle gold foil.');
  await page.locator('#cc-name').fill('Priya Nair');
  await page.locator('#cc-email').fill('priya@example.test');
  await page.locator('#cc-phone').fill('+91 98765 11111');
  await page.getByRole('button', { name: 'Send Custom Cake Enquiry' }).click();
  await expect(page.getByRole('heading', { name: /Thank you, Priya Nair!/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Share Cake Reference Photos on WhatsApp/i }))
    .toHaveAttribute('href', /^https:\/\/wa\.me\/910000000000\?text=/);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: '← Back to Signature Menu' }).click();
  await expect(page.getByText('32 bakes left across 5 items for tomorrow')).toBeVisible();

  await page.getByRole('button', { name: /Add The Brookie/i }).click();
  await page.getByRole('button', { name: /Continue to Slot & Delivery Details/i }).click();
  await expect(page.getByRole('button', { name: /Reserve Baking Slot · ₹2,100/i })).toBeVisible();

  // Exercise Saved Address Picker, Order Instructions & Expandable Total Bill
  await page.getByLabel(/Order Instructions/i).fill('Keep gift ribbon separate');
  await page.getByRole('button', { name: /Saved Delivery Addresses/i }).click();
  await expectNoAxeViolations(page);
  await page.locator('#ap-maps').fill('https://maps.app.goo.gl/vizagdemo');
  await page.locator('#ap-flat').fill('Flat 401, Ocean View, Beach Road');
  await page.getByRole('button', { name: 'CONFIRM LOCATION' }).click();
  await expect(page.getByRole('button', { name: /Delivery at Home/i })).toBeVisible();

  await page.getByRole('button', { name: /Total Bill ₹2,100/i }).click();
  await expect(page.getByText('Item Total')).toBeVisible();

  await page.getByLabel('Full Name').fill('Ananya Rao');
  await page.getByLabel('Email Address').fill('ananya@example.test');
  await page.getByLabel('WhatsApp Phone Number').fill('+91 98765 43210');
  await page.getByLabel(/Gift Note/i).fill('Happy Birthday!');
  await page.getByRole('button', { name: /RESERVE SLOT/i }).click();

  await expect(page.getByRole('heading', { name: /Thank you, Ananya Rao!/i })).toBeVisible();
  await expect(page.getByText('0000000000')).toBeVisible();
  const waLink = page.getByRole('link', { name: /Send Payment Screenshot on WhatsApp/i });
  await expect(waLink).toHaveAttribute('href', /^https:\/\/wa\.me\/910000000000\?text=/);
  expect(submittedPayload).toMatchObject({
    tenantId: 'lacreme',
    sourcePage: '/lacreme',
    fields: {
      full_name: 'Ananya Rao',
      email: 'ananya@example.test',
      total_inr: 2100,
      address_label: 'Home',
      order_instructions: 'Keep gift ribbon separate'
    }
  });
  await expectNoAxeViolations(page);
});
