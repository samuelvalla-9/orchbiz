import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  KITCHEN_PASSCODE_HEADER,
  LACREME_KITCHEN_API_PATH,
  LACREME_KITCHEN_VERIFY_PATH,
  LaCremeKitchenStore
} from './lacreme-kitchen.store';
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
  let store: LaCremeKitchenStore;

  beforeEach(async () => {
    if (typeof window.localStorage?.removeItem === 'function') {
      window.localStorage.removeItem('lacreme_saved_addresses_v1');
    }
    if (typeof window.sessionStorage?.removeItem === 'function') {
      window.sessionStorage.removeItem('lacreme_kitchen_passcode_v1');
    }
    window.history.replaceState({}, '', '/lacreme');
    await TestBed.configureTestingModule({
      imports: [LaCremePreorderComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    store = TestBed.inject(LaCremeKitchenStore);
    store.lock();
    store.resetDefaults();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LaCremePreorderComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    store.lock();
    if (typeof window.localStorage?.removeItem === 'function') {
      window.localStorage.removeItem('lacreme_saved_addresses_v1');
    }
    if (typeof window.sessionStorage?.removeItem === 'function') {
      window.sessionStorage.removeItem('lacreme_kitchen_passcode_v1');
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

  function loadInitial(kitchenConfigured = false): void {
    http.expectOne(LACREME_KITCHEN_API_PATH).flush(
      kitchenConfigured
        ? {
            configured: true,
            dateItemCaps: {},
            bookedByDateItem: {},
            menuItems: store.state().menuItems
          }
        : {
            configured: false,
            dateItemCaps: {},
            bookedByDateItem: {},
            menuItems: []
          }
    );
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush(demoContact);
    fixture.detectChanges();
  }

  function mountKitchenRoute(): void {
    http.expectOne(LACREME_KITCHEN_API_PATH).flush({
      configured: false,
      dateItemCaps: {},
      bookedByDateItem: {},
      menuItems: []
    });
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush(demoContact);
    window.history.replaceState({}, '', '/lacreme/kitchen');
    fixture = TestBed.createComponent(LaCremePreorderComponent);
    fixture.detectChanges();
    loadInitial(false);
  }

  function unlockKitchen(passcode = 'owner-secret-123'): void {
    fill('#kc-passcode', passcode);
    const form = fixture.nativeElement.querySelector('.kc-auth-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const verifyReq = http.expectOne(LACREME_KITCHEN_VERIFY_PATH);
    expect(verifyReq.request.method).toBe('POST');
    expect(verifyReq.request.headers.get(KITCHEN_PASSCODE_HEADER)).toBe(passcode);
    verifyReq.flush({ authenticated: true });
    fixture.detectChanges();
  }

  function flushKitchenSave(passcode = 'owner-secret-123'): void {
    const putReq = http.expectOne(LACREME_KITCHEN_API_PATH);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.headers.get(KITCHEN_PASSCODE_HEADER)).toBe(passcode);
    putReq.flush({ configured: true, ...putReq.request.body });
    fixture.detectChanges();
  }

  function goToDetails(): void {
    const btn = fixture.nativeElement.querySelector('.lc-continue-btn') as HTMLButtonElement;
    btn.click();
    fixture.detectChanges();
  }

  it('renders La Crème menu items on step 1, hides (10:30 PM+) and Owner Kitchen Controls, and defaults date to tomorrow on step 2', () => {
    loadInitial();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('La Crème');
    expect(el.textContent).toContain('After-Hours Pre-Orders');
    expect(el.textContent).toContain('Reserve Tomorrow’s Fresh Bake');
    expect(el.textContent).not.toContain('10:30');
    expect(el.textContent).not.toContain('Owner Kitchen Controls');
    expect(el.querySelector('.lc-kitchen-link')).toBeNull();
    expect(el.textContent).not.toContain('Direct UPI · Zero Gateway Fees');
    expect(el.textContent).not.toContain('Christmas');
    expect(el.textContent).not.toContain('zero checkout markups');
    expect(el.textContent).not.toContain('—');
    expect(el.textContent).toContain('By Demo Baker');
    expect(el.textContent).toContain('31 bakes left across 5 items for tomorrow');
    expect(el.textContent).toContain('6 of 6 left for tomorrow');
    expect(el.textContent).toContain('8 of 8 left for tomorrow');
    expect(el.textContent).toContain('Signature Tasting Box');
    expect(el.textContent).toContain('The Brookie');
    expect(el.textContent).toContain('Classic Nutella Scoopie');
    expect(el.textContent).toContain('Matilda Cake');

    // Step 1 shows menu & cart only; slot/delivery form is on step 2
    expect(el.querySelector('#lc-date')).toBeNull();
    expect(el.querySelector('#lc-name')).toBeNull();

    const oosButton = el.querySelector('.lc-oos-btn') as HTMLButtonElement;
    expect(oosButton).not.toBeNull();
    expect(oosButton.disabled).toBe(true);
    expect(oosButton.textContent).toContain('Sold Out');

    goToDetails();
    expect(el.querySelector('#menu-heading')).toBeNull();

    const dateInput = el.querySelector('#lc-date') as HTMLInputElement;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const expectedIso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    expect(dateInput.value).toBe(expectedIso);
  });

  it('auto-calculates exact total in INR as quantities change', () => {
    loadInitial();
    const el: HTMLElement = fixture.nativeElement;
    // Defaults to 1x Signature Tasting Box (₹1,250)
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
    loadInitial();
    goToDetails();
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
    loadInitial();
    const el: HTMLElement = fixture.nativeElement;
    const addBrookie = el.querySelector('button[aria-label*="Add The Brookie"]') as HTMLButtonElement;
    addBrookie.click();
    fixture.detectChanges();
    goToDetails();

    fill('#lc-name', 'Riya Sharma');
    fill('#lc-email', 'riya@example.com');
    fill('#lc-phone', '+91 98765 43210');
    fill('#lc-maps', 'https://maps.app.goo.gl/vizagpin123');
    fill('#lc-flat', 'Flat 302, 3rd Floor, Sea View Apts, MVP Colony');
    fill('#lc-gift', 'Happy Birthday!');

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
        gift_note: 'Happy Birthday!',
        _hp: ''
      }
    });
    expect(req.request.body.fields.order_id).toMatch(/^LC-\d{8}-\d{4}$/);
    expect(req.request.body.fields.items).toEqual([
      'Signature Tasting Box × 1 (₹1,250)',
      'The Brookie × 1 (₹850)'
    ]);

    req.flush({ leadId: 'lead-lc-1', tenantId: 'lacreme', duplicate: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(el.textContent).toContain('Slot Reserved');
    expect(el.textContent).not.toContain('—');
    expect(el.textContent).not.toContain('already pre-filled');
    expect(el.textContent).toContain(demoContact.upiNumber);
    expect(el.textContent).toContain(demoContact.upiPayee);
    expect(el.textContent).toContain('29 bakes left across 5 items for tomorrow');

    const waBtn = el.querySelector('.lc-btn-whatsapp') as HTMLAnchorElement;
    expect(waBtn).not.toBeNull();
    const href = waBtn.getAttribute('href') ?? '';
    expect(href.startsWith(`https://wa.me/${demoContact.whatsappNumber}?text=`)).toBe(true);
    const decoded = decodeURIComponent(href.split('?text=')[1]);
    expect(decoded).toContain('Hi Baker!');
    expect(decoded).toContain(req.request.body.fields.order_id);
    expect(decoded).toContain('Riya Sharma');
    expect(decoded).toContain('Signature Tasting Box');
    expect(decoded).toContain('₹2,100');
    expect(decoded).toContain('https://maps.app.goo.gl/vizagpin123');
  });

  it('refreshes live kitchen stock when /api/leads returns 409 Conflict', () => {
    loadInitial(true);
    goToDetails();
    const el: HTMLElement = fixture.nativeElement;

    fill('#lc-name', 'Riya Sharma');
    fill('#lc-email', 'riya@example.com');
    fill('#lc-phone', '+91 98765 43210');
    fill('#lc-maps', 'https://maps.app.goo.gl/vizagpin123');
    fill('#lc-flat', 'Flat 302, 3rd Floor, Sea View Apts, MVP Colony');

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/leads');
    req.flush({ error: 'kitchen_cap_exceeded' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(LACREME_KITCHEN_API_PATH).flush({
      configured: true,
      dateItemCaps: {},
      bookedByDateItem: {},
      menuItems: store.state().menuItems
    });
    fixture.detectChanges();

    expect(el.textContent).toContain('Remaining daily stock just changed');
  });

  it('does not accept orders when the contact file is missing', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Loading pre-order details');
    http.expectOne(LACREME_KITCHEN_API_PATH).flush({ configured: false, dateItemCaps: {}, bookedByDateItem: {}, menuItems: [] });
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush('Not found', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Pre-order details are unavailable');
    expect(el.querySelector('button[type="submit"]')).toBeNull();
    http.expectNone('/api/leads');
  });

  it('does not accept orders when contact details are invalid', () => {
    http.expectOne(LACREME_KITCHEN_API_PATH).flush({ configured: false, dateItemCaps: {}, bookedByDateItem: {}, menuItems: [] });
    http.expectOne(LACREME_CONTACT_CONFIG_PATH).flush({ ...demoContact, whatsappNumber: 'not-a-number' });
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Pre-order details are unavailable');
    expect(el.querySelector('button[type="submit"]')).toBeNull();
    http.expectNone('/api/leads');
  });

  it('saves a delivery address, expands bill details without coupons, and submits exact menu total + order instructions', () => {
    loadInitial();
    const el: HTMLElement = fixture.nativeElement;

    // Coupons are completely removed
    expect(el.textContent).not.toContain('Savings Corner');
    expect(el.textContent).not.toContain('Apply Coupon');

    // Add The Brookie -> total ₹2,100 on step 1, then continue to step 2
    (el.querySelector('button[aria-label*="Add The Brookie"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.lc-cart-total')?.textContent?.trim()).toBe('₹2,100');
    expect(el.querySelector('.bb-sticky-price')?.textContent?.trim()).toBe('₹2,100');

    // Sticky bar on step 1 advances to step 2 (Slot & Details)
    (el.querySelector('.bb-sticky-cta') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('#details-heading')).not.toBeNull();

    // Expand Total Bill breakdown on step 2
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

  it('locks /lacreme/kitchen behind a server-verified owner passcode and saves changes live', () => {
    mountKitchenRoute();
    const el: HTMLElement = fixture.nativeElement;

    // Locked by default: no menu controls rendered in the DOM
    expect(el.textContent).toContain('Sign In to Kitchen Controls');
    expect(el.textContent).not.toContain('Per-Item Daily Caps & Pre-Order Menu');
    expect(el.querySelector('.kc-list')).toBeNull();

    // Rejects wrong passcode
    fill('#kc-passcode', 'wrong-pin');
    (el.querySelector('.kc-auth-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    http.expectOne(LACREME_KITCHEN_VERIFY_PATH).flush(
      { error: 'invalid_passcode' },
      { status: 401, statusText: 'Unauthorized' }
    );
    fixture.detectChanges();
    expect(el.textContent).toContain('Incorrect owner passcode');
    expect(el.querySelector('.kc-list')).toBeNull();

    // Unlocks with valid passcode
    unlockKitchen();
    expect(el.textContent).toContain('Per-Item Daily Caps & Pre-Order Menu');
    expect(el.textContent).not.toContain('Cap Full');

    // Increase The Brookie default daily cap by +1 (8 -> 9) and save to server
    const incBrookieCap = el.querySelector(
      'button[aria-label="Increase default daily cap for The Brookie"]'
    ) as HTMLButtonElement;
    incBrookieCap.click();
    flushKitchenSave();

    // Edit Matilda Cake inline (name, price, daily cap, description, photo URL)
    const editMatilda = el.querySelector(
      'button[aria-label="Edit Matilda Cake"]'
    ) as HTMLButtonElement;
    editMatilda.click();
    fixture.detectChanges();

    fill('#kc-edit-name-matilda-cake', 'Matilda Chocolate Cake');
    fill('#kc-edit-price-matilda-cake', '720');
    fill('#kc-edit-cap-matilda-cake', '7');
    fill('#kc-edit-desc-matilda-cake', 'Updated ultra-rich Belgian chocolate cake in a signature tin.');
    fill('#kc-edit-img-matilda-cake', 'https://example.test/matilda.jpg');
    const saveEditBtn = Array.from(el.querySelectorAll('.kc-edit-form button')).find(
      (btn) => btn.textContent?.includes('Save Changes')
    ) as HTMLButtonElement;
    saveEditBtn.click();
    flushKitchenSave();

    // Mark Classic Nutella Scoopie sold out without affecting other items
    const scoopieRow = Array.from(el.querySelectorAll('.kc-item')).find((li) =>
      li.textContent?.includes('Classic Nutella Scoopie')
    ) as HTMLElement;
    const markScoopieOos = Array.from(scoopieRow.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('Mark Sold Out')
    ) as HTMLButtonElement;
    markScoopieOos.click();
    flushKitchenSave();

    // Hide the first item (Signature Tasting Box) from the pre-order menu
    const hideButtons = Array.from(el.querySelectorAll('.kc-item button')).filter(
      (btn) => btn.textContent?.includes('Hide from Menu')
    ) as HTMLButtonElement[];
    hideButtons[0].click();
    flushKitchenSave();

    // Return to Customer Page and verify edits and per-item stock updates
    (el.querySelector('.kc-back-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(window.location.pathname).toBe('/lacreme');
    expect(el.textContent).not.toContain('Signature Tasting Box');
    expect(el.textContent).toContain('9 of 9 left for tomorrow');
    expect(el.textContent).toContain('Matilda Chocolate Cake');
    expect(el.textContent).toContain('₹720');
    expect(el.textContent).toContain('7 of 7 left for tomorrow');
    expect(el.textContent).toContain('Updated ultra-rich Belgian chocolate cake in a signature tin.');
    const matildaImg = el.querySelector('img[alt="Matilda Chocolate Cake"]') as HTMLImageElement;
    expect(matildaImg?.getAttribute('src')).toBe('https://example.test/matilda.jpg');
    expect(el.textContent).toContain('Sold out');
    expect((el.querySelector('.lc-continue-btn') as HTMLButtonElement).disabled).toBe(false);

    // Reopen /lacreme/kitchen: still authenticated in this session; test Lock Controls
    window.history.replaceState({}, '', '/lacreme/kitchen');
    fixture = TestBed.createComponent(LaCremePreorderComponent);
    fixture.detectChanges();
    loadInitial(true);
    const el2: HTMLElement = fixture.nativeElement;
    (el2.querySelector('.kc-lock-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el2.textContent).toContain('Sign In to Kitchen Controls');
    expect(el2.querySelector('.kc-list')).toBeNull();
  });

  it('enforces full-date hard stop after owner marks whole date full', () => {
    mountKitchenRoute();
    unlockKitchen();
    const el: HTMLElement = fixture.nativeElement;

    const markDateFullBtn = Array.from(el.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('Mark Whole Date Full')
    ) as HTMLButtonElement;
    markDateFullBtn.click();
    flushKitchenSave();
    expect(el.textContent).toContain('ALL SOLD OUT');

    (el.querySelector('.kc-back-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Slots Full:');
    const continueBtn = el.querySelector('.lc-continue-btn') as HTMLButtonElement;
    expect(continueBtn.disabled).toBe(true);
    expect(continueBtn.textContent).toContain('Slots Full for Selected Date');
    http.expectNone('/api/leads');
  });

  it('clears sold-out badge and stockNote when raising default daily cap on an out-of-stock item', () => {
    mountKitchenRoute();
    unlockKitchen();
    const el: HTMLElement = fixture.nativeElement;

    const kinderCapInput = el.querySelector(
      'input[aria-label="Default daily cap for Kinder Bueno Tub"]'
    ) as HTMLInputElement;
    kinderCapInput.value = '5';
    kinderCapInput.dispatchEvent(new Event('input'));
    flushKitchenSave();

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
    goToDetails();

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

  it('supports Custom Celebration Cake enquiries without UPI prompt or touching regular daily stock', () => {
    loadInitial();
    const el: HTMLElement = fixture.nativeElement;

    const customTab = Array.from(el.querySelectorAll('.lc-mode-btn')).find((btn) =>
      btn.textContent?.includes('Custom Cakes')
    ) as HTMLButtonElement;
    customTab.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Request a Custom Cake');
    expect(el.textContent).not.toContain('—');
    expect(el.textContent).not.toContain('Christmas');
    expect(el.textContent).not.toContain('10:30');
    expect(el.querySelector('.lc-steps')).toBeNull();

    // Rejects invalid submission without posting
    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Please describe your cake design');
    expect(el.textContent).toContain('Please enter your full name.');
    http.expectNone('/api/leads');

    const selectField = (selector: string, value: string): void => {
      const select = el.querySelector(selector) as HTMLSelectElement;
      select.value = value;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };

    selectField('#cc-occasion', 'Wedding / Engagement');
    selectField('#cc-tiers', '2 Tiers');
    selectField('#cc-weight', '2 kg (Serves ~18-22)');
    selectField('#cc-flavour', 'Belgian Dark Chocolate');
    selectField('#cc-budget', '₹3,500 - ₹6,000');
    fill('#cc-message', 'Forever & Always');
    fill('#cc-design', '2-tier ivory & gold buttercream wedding cake with pearl accents.');
    fill('#cc-ref-link', 'https://www.instagram.com/p/demo123');
    fill('#cc-name', 'Priya Nair');
    fill('#cc-email', 'priya@example.com');
    fill('#cc-phone', '+91 98765 11111');

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const req = http.expectOne('/api/leads');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({
      tenantId: 'lacreme',
      sourcePage: '/lacreme',
      fields: {
        order_type: 'custom-cake',
        full_name: 'Priya Nair',
        email: 'priya@example.com',
        phone: '+91 98765 11111',
        total_inr: 0,
        occasion: 'Wedding / Engagement',
        cake_tiers: '2 Tiers',
        cake_weight: '2 kg (Serves ~18-22)',
        cake_flavour: 'Belgian Dark Chocolate',
        cake_message: 'Forever & Always',
        reference_link: 'https://www.instagram.com/p/demo123',
        _hp: ''
      }
    });
    expect(req.request.body.fields.order_id).toMatch(/^LCC-\d{8}-\d{4}$/);
    expect(req.request.body.fields.items_json).toBeUndefined();

    req.flush({ leadId: 'lead-lcc-1', tenantId: 'lacreme', duplicate: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(el.textContent).toContain('Custom Cake Enquiry Received');
    expect(el.textContent).toContain('Thank you, Priya Nair!');
    expect(el.textContent).toContain('No payment is needed right now.');
    expect(el.textContent).not.toContain(demoContact.upiNumber);
    expect(el.textContent).not.toContain('—');

    const waBtn = el.querySelector('.cc-btn-whatsapp') as HTMLAnchorElement;
    expect(waBtn).not.toBeNull();
    const href = waBtn.getAttribute('href') ?? '';
    expect(href.startsWith(`https://wa.me/${demoContact.whatsappNumber}?text=`)).toBe(true);
    const decoded = decodeURIComponent(href.split('?text=')[1]);
    expect(decoded).toContain(req.request.body.fields.order_id);
    expect(decoded).toContain('Wedding / Engagement');
    expect(decoded).toContain('2 Tiers');
    expect(decoded).toContain('2-tier ivory & gold buttercream wedding cake');

    // Returning to Signature Menu confirms regular batch stock is untouched
    const backBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Back to Signature Menu')
    ) as HTMLButtonElement;
    backBtn.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('31 bakes left across 5 items for tomorrow');
  });

  it('reveals a custom flavour text input when "Custom / Discuss with Baker" is selected', () => {
    loadInitial();
    const el: HTMLElement = fixture.nativeElement;

    const customTab = Array.from(el.querySelectorAll('.lc-mode-btn')).find((btn) =>
      btn.textContent?.includes('Custom Cakes')
    ) as HTMLButtonElement;
    customTab.click();
    fixture.detectChanges();

    expect(el.querySelector('#cc-custom-flavour')).toBeNull();

    const select = el.querySelector('#cc-flavour') as HTMLSelectElement;
    select.value = 'Custom / Discuss with Baker';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.querySelector('#cc-custom-flavour')).not.toBeNull();

    fill('#cc-custom-flavour', '  Pistachio Rose & Cardamom  ');
    fill('#cc-design', 'Single-tier pistachio green & gold cake.');
    fill('#cc-name', 'Meera Kapoor');
    fill('#cc-email', 'meera@example.com');
    fill('#cc-phone', '+91 98765 22222');

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const req = http.expectOne('/api/leads');
    expect(req.request.body.fields.cake_flavour).toBe('Pistachio Rose & Cardamom');
    expect(req.request.body.fields.items_summary).toContain('Pistachio Rose & Cardamom');

    req.flush({ leadId: 'lead-lcc-2', tenantId: 'lacreme', duplicate: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(el.textContent).toContain('Pistachio Rose & Cardamom');
    const waHref = (el.querySelector('.cc-btn-whatsapp') as HTMLAnchorElement).getAttribute('href') ?? '';
    expect(decodeURIComponent(waHref)).toContain('Flavour: Pistachio Rose & Cardamom');
  });
});
