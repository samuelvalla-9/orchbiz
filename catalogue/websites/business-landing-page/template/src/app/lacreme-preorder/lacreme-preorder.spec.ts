import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LaCremeKitchenStore } from './lacreme-kitchen.store';
import { LACREME_CONTACT_CONFIG_PATH, LaCremePreorderComponent } from './lacreme-preorder';

const demoContact = {
  ownerName: 'Demo Baker',
  greetingName: 'Baker',
  upiNumber: '0000000000',
  upiPayee: 'Example Payee',
  whatsappNumber: '910000000000'
};

describe('LaCremePreorderComponent', () => {
  let fixture: ComponentFixture<LaCremePreorderComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    if (typeof window.localStorage?.removeItem === 'function') {
      window.localStorage.removeItem('lacreme_saved_addresses_v1');
      window.localStorage.removeItem('lacreme_kitchen_state_v2');
    }
    window.history.replaceState({}, '', '/lacreme');
    await TestBed.configureTestingModule({
      imports: [LaCremePreorderComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    TestBed.inject(LaCremeKitchenStore).resetDefaults();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LaCremePreorderComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    if (typeof window.localStorage?.removeItem === 'function') {
      window.localStorage.removeItem('lacreme_saved_addresses_v1');
      window.localStorage.removeItem('lacreme_kitchen_state_v2');
    }
    window.history.replaceState({}, '', '/');
  });

  function fill(selector: string, value: string): void {
    const el = fixture.nativeElement.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    el.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function loadContact(): void {
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush(demoContact);
    fixture.detectChanges();
  }

  it('renders La Crème menu items, daily slots remaining, disabled out-of-stock item, and defaults date to tomorrow', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('La Crème');
    expect(el.textContent).toContain('After-Hours & Next-Day Pre-Orders');
    expect(el.textContent).toContain('Signature Pre-Orders');
    expect(el.textContent).not.toContain('Direct UPI · Zero Gateway Fees');
    expect(el.textContent).not.toContain('Christmas Special &');
    expect(el.textContent).not.toContain('zero checkout markups');
    expect(el.textContent).not.toContain('—');
    expect(el.textContent).toContain('By Demo Baker');
    expect(el.textContent).toContain('24 bakes left across 5 items for tomorrow');
    expect(el.textContent).toContain('3 of 6 left for tomorrow');
    expect(el.textContent).toContain('6 of 8 left for tomorrow');
    expect(el.textContent).toContain('Christmas Special Box');
    expect(el.textContent).toContain('The Brookie');
    expect(el.textContent).toContain('Classic Nutella Scoopie');
    expect(el.textContent).toContain('Matilda Cake');

    const oosButton = el.querySelector('.lc-oos-btn') as HTMLButtonElement;
    expect(oosButton).not.toBeNull();
    expect(oosButton.disabled).toBe(true);
    expect(oosButton.textContent).toContain('Sold Out');

    const dateInput = el.querySelector('#lc-date') as HTMLInputElement;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const expectedIso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    expect(dateInput.value).toBe(expectedIso);
  });

  it('auto-calculates exact total in INR as quantities change', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;
    // Defaults to 1x Christmas Special Box (₹1,250)
    expect(el.querySelector('.lc-cart-total')?.textContent?.trim()).toBe('₹1,250');

    const addBrookie = el.querySelector('button[aria-label*="Add The Brookie"]') as HTMLButtonElement;
    addBrookie.click();
    fixture.detectChanges();
    expect(el.querySelector('.lc-cart-total')?.textContent?.trim()).toBe('₹2,100');

    const addMatilda = el.querySelector('button[aria-label*="Add Matilda Cake"]') as HTMLButtonElement;
    addMatilda.click();
    fixture.detectChanges();
    expect(el.querySelector('.lc-cart-total')?.textContent?.trim()).toBe('₹2,780');
  });

  it('shows exact third-party courier notice right above submit and blocks invalid submissions', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Delivery via third-party courier (Rapido)');
    expect(el.textContent).toContain('Delivery fees depend on distance (per km)');
    expect(el.textContent).toContain('SMS with a tracking link upon dispatch');

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Please enter your full name.');
    expect(el.textContent).toContain('Please enter your email address');
    http.expectNone('/api/leads');
  });

  it('submits the lacreme payload to /api/leads and shows confirmation with UPI & WhatsApp CTA', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;
    const addBrookie = el.querySelector('button[aria-label*="Add The Brookie"]') as HTMLButtonElement;
    addBrookie.click();
    fixture.detectChanges();

    fill('#lc-name', 'Riya Sharma');
    fill('#lc-email', 'riya@example.com');
    fill('#lc-phone', '+91 98765 43210');
    fill('#lc-maps', 'https://maps.app.goo.gl/vizagpin123');
    fill('#lc-flat', 'Flat 302, 3rd Floor, Sea View Apts, MVP Colony');
    fill('#lc-gift', 'Merry Christmas!');

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const req = http.expectOne('/api/leads');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({
      tenantId: 'lacreme',
      sourcePage: '/lacreme',
      fields: {
        full_name: 'Riya Sharma',
        email: 'riya@example.com',
        phone: '+91 98765 43210',
        total_inr: 2100,
        maps_link: 'https://maps.app.goo.gl/vizagpin123',
        flat_floor_landmark: 'Flat 302, 3rd Floor, Sea View Apts, MVP Colony',
        gift_note: 'Merry Christmas!',
        _hp: ''
      }
    });
    expect(req.request.body.fields.order_id).toMatch(/^LC-\d{8}-\d{4}$/);
    expect(req.request.body.fields.items).toEqual([
      'Christmas Special Box × 1 (₹1,250)',
      'The Brookie × 1 (₹850)'
    ]);

    req.flush({ leadId: 'lead-lc-1', tenantId: 'lacreme', duplicate: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(el.textContent).toContain('Slot Reserved');
    expect(el.textContent).not.toContain('—');
    expect(el.textContent).not.toContain('already pre-filled');
    expect(el.textContent).toContain(demoContact.upiNumber);
    expect(el.textContent).toContain(demoContact.upiPayee);
    expect(el.textContent).toContain('22 bakes left across 5 items for tomorrow');

    const waBtn = el.querySelector('.lc-btn-whatsapp') as HTMLAnchorElement;
    expect(waBtn).not.toBeNull();
    const href = waBtn.getAttribute('href') ?? '';
    expect(href.startsWith(`https://wa.me/${demoContact.whatsappNumber}?text=`)).toBe(true);
    const decoded = decodeURIComponent(href.split('?text=')[1]);
    expect(decoded).toContain('Hi Baker!');
    expect(decoded).toContain(req.request.body.fields.order_id);
    expect(decoded).toContain('Riya Sharma');
    expect(decoded).toContain('Christmas Special Box');
    expect(decoded).toContain('₹2,100');
    expect(decoded).toContain('https://maps.app.goo.gl/vizagpin123');
  });

  it('does not accept orders when the contact file is missing', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Loading pre-order details');
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush('Not found', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Pre-order details are unavailable');
    expect(el.querySelector('button[type="submit"]')).toBeNull();
    http.expectNone('/api/leads');
  });

  it('does not accept orders when contact details are invalid', () => {
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush({ ...demoContact, whatsappNumber: 'not-a-number' });
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Pre-order details are unavailable');
    expect(el.querySelector('button[type="submit"]')).toBeNull();
    http.expectNone('/api/leads');
  });

  it('saves a delivery address, expands bill details without coupons, and submits exact menu total + order instructions', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;

    // Coupons are completely removed
    expect(el.textContent).not.toContain('Savings Corner');
    expect(el.textContent).not.toContain('Apply Coupon');

    // Add The Brookie -> total ₹2,100
    (el.querySelector('button[aria-label*="Add The Brookie"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.lc-cart-total')?.textContent?.trim()).toBe('₹2,100');
    expect(el.querySelector('.bb-sticky-price')?.textContent?.trim()).toBe('₹2,100');

    // Expand Total Bill breakdown
    (el.querySelector('.bb-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('#lc-bill-breakdown')?.textContent).toContain('Item Total');
    expect(el.querySelector('#lc-bill-breakdown')?.textContent).toContain('₹0');

    // Save a Home delivery address via the Address Picker
    (el.querySelector('.ap-summary-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    fill('#ap-maps', 'https://maps.app.goo.gl/savedhome');
    fill('#ap-flat', 'Flat 501, Palm Grove, Beach Road');
    (el.querySelector('.ap-confirm-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect((el.querySelector('#lc-maps') as HTMLInputElement).value).toBe('https://maps.app.goo.gl/savedhome');
    expect((el.querySelector('#lc-flat') as HTMLInputElement).value).toBe('Flat 501, Palm Grove, Beach Road');
    expect(el.querySelector('.ap-summary-btn')?.textContent).toContain('Delivery at Home');

    fill('#lc-instructions', 'Less sweet please');
    fill('#lc-name', 'Riya Sharma');
    fill('#lc-email', 'riya@example.com');
    fill('#lc-phone', '+91 98765 43210');

    // Submit via the sticky bottom bar CTA
    (el.querySelector('.bb-sticky-cta') as HTMLButtonElement).click();
    fixture.detectChanges();

    const req = http.expectOne('/api/leads');
    expect(req.request.body.fields).toMatchObject({
      total_inr: 2100,
      address_label: 'Home',
      maps_link: 'https://maps.app.goo.gl/savedhome',
      flat_floor_landmark: 'Flat 501, Palm Grove, Beach Road',
      order_instructions: 'Less sweet please'
    });
    expect(req.request.body.fields.coupon_code).toBeUndefined();
    expect(req.request.body.fields.discount_inr).toBeUndefined();
    req.flush({ leadId: 'lead-lc-addr', tenantId: 'lacreme', duplicate: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(el.textContent).toContain('Less sweet please');
  });

  it('lets the owner customize per-item daily caps, cap individual items or whole dates, and hide menu items', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;

    // Open Owner Kitchen Controls
    (el.querySelector('.lc-kitchen-link') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Per-Item Daily Caps & Pre-Order Menu');

    // Increase The Brookie default daily cap by +1 (8 -> 9 -> 7 left for tomorrow)
    const incBrookieCap = el.querySelector(
      'button[aria-label="Increase default daily cap for The Brookie"]'
    ) as HTMLButtonElement;
    incBrookieCap.click();
    fixture.detectChanges();

    // Cap Matilda Cake full for tomorrow without affecting other items
    const capMatildaFull = el.querySelector(
      'button[aria-label^="Cap Full for Matilda Cake"]'
    ) as HTMLButtonElement;
    capMatildaFull.click();
    fixture.detectChanges();

    // Hide the first item (Christmas Special Box) from the pre-order menu
    const hideButtons = Array.from(el.querySelectorAll('.kc-item button')).filter(
      (btn) => btn.textContent?.includes('Hide from Menu')
    ) as HTMLButtonElement[];
    hideButtons[0].click();
    fixture.detectChanges();

    // Return to Customer Page and verify per-item cap updates independently
    (el.querySelector('.kc-back-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.textContent).not.toContain('Christmas Special Box');
    expect(el.textContent).toContain('7 of 9 left for tomorrow'); // The Brookie updated cap
    expect(el.textContent).toContain('Sold out for tomorrow'); // Matilda Cake capped for date
    // Still other items available so checkout is NOT closed yet
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(false);

    // Now reopen Kitchen Controls and mark the entire date closed
    (el.querySelector('.lc-kitchen-link') as HTMLButtonElement).click();
    fixture.detectChanges();
    const markDateFullBtn = Array.from(el.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('Mark Whole Date Full')
    ) as HTMLButtonElement;
    markDateFullBtn.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('ALL SOLD OUT');

    // Return to Customer Page: banner and submit button enforce full-date hard stop
    (el.querySelector('.kc-back-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Slots Full:');
    const submitBtn = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.textContent).toContain('Slots Full for Selected Date');

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.textContent).toContain('All items are sold out for this date');
    http.expectNone('/api/leads');
  });

  it('clears sold-out badge and stockNote when raising default daily cap on an out-of-stock item', () => {
    loadContact();
    const el: HTMLElement = fixture.nativeElement;

    (el.querySelector('.lc-kitchen-link') as HTMLButtonElement).click();
    fixture.detectChanges();

    const kinderCapInput = el.querySelector(
      'input[aria-label="Default daily cap for Kinder Bueno Tub"]'
    ) as HTMLInputElement;
    kinderCapInput.value = '5';
    kinderCapInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (el.querySelector('.kc-back-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    const kinderCard = Array.from(el.querySelectorAll('.lc-menu-item')).find((li) =>
      li.textContent?.includes('Kinder Bueno Tub')
    ) as HTMLElement;
    expect(kinderCard.textContent).toContain('5 of 5 left for tomorrow');
    expect(kinderCard.textContent).not.toContain('Sold out');
    expect(kinderCard.textContent).not.toContain('Out of Stock');

    const addKinder = kinderCard.querySelector('button[aria-label*="Add Kinder Bueno Tub"]') as HTMLButtonElement;
    addKinder.click();
    fixture.detectChanges();

    fill('#lc-name', 'Riya Sharma');
    fill('#lc-email', 'riya@example.com');
    fill('#lc-phone', '+91 98765 43210');
    fill('#lc-maps', 'https://maps.app.goo.gl/vizagpin123');
    fill('#lc-flat', 'Flat 302, 3rd Floor, Sea View Apts, MVP Colony');

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/leads');
    req.flush({ leadId: 'lead-lc-kinder', tenantId: 'lacreme', duplicate: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    const anotherBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Place Another Pre-Order')
    ) as HTMLButtonElement;
    anotherBtn.click();
    fixture.detectChanges();

    const kinderCardAfter = Array.from(el.querySelectorAll('.lc-menu-item')).find((li) =>
      li.textContent?.includes('Kinder Bueno Tub')
    ) as HTMLElement;
    expect(kinderCardAfter.textContent).toContain('4 of 5 left for tomorrow');
    expect(kinderCardAfter.textContent).not.toContain('Sold out');
    expect(kinderCardAfter.textContent).not.toContain('Out of Stock');
  });
});
