import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';

import {
  AddressLabel,
  LaCremeAddressPickerComponent,
  SavedDeliveryAddress
} from './lacreme-address-picker/lacreme-address-picker';
import { LaCremeBillBarComponent } from './lacreme-bill-bar/lacreme-bill-bar';
import { LaCremeCustomCakeComponent } from './lacreme-custom-cake/lacreme-custom-cake';
import { LaCremeKitchenControlsComponent } from './lacreme-kitchen-controls/lacreme-kitchen-controls';
import {
  BakeryMenuItem,
  LaCremeKitchenStore
} from './lacreme-kitchen.store';

export type { BakeryMenuItem } from './lacreme-kitchen.store';

export interface OrderedLineItem {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ConfirmedOrder {
  orderId: string;
  leadId: string;
  customerName: string;
  email: string;
  phone: string;
  fulfilmentType: string;
  deliveryDateLabel: string;
  deliverySlot: string;
  addressLabel: string;
  mapsLink: string;
  flatFloorLandmark: string;
  orderInstructions: string;
  giftNote: string;
  items: OrderedLineItem[];
  totalInr: number;
  whatsappUrl: string;
}

export interface LaCremeContact {
  ownerName: string;
  greetingName: string;
  upiNumber: string;
  upiPayee: string;
  whatsappNumber: string;
}

export const LACREME_TENANT_ID = 'lacreme';
export const LACREME_CONTACT_CONFIG_PATH = 'assets/demos/lacreme/contact.json';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9()\s-]{10,18}$/;
const MAPS_URL_PATTERN = /^https?:\/\/.+/i;

function isLaCremeContact(value: unknown): value is LaCremeContact {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const contact = value as Record<string, unknown>;
  const nonBlank = (field: unknown): field is string =>
    typeof field === 'string' && field.trim().length > 0;
  return nonBlank(contact['ownerName']) &&
    nonBlank(contact['greetingName']) &&
    nonBlank(contact['upiPayee']) &&
    typeof contact['upiNumber'] === 'string' && /^\d{10}$/.test(contact['upiNumber']) &&
    typeof contact['whatsappNumber'] === 'string' && /^[1-9]\d{6,14}$/.test(contact['whatsappNumber']);
}

export const DELIVERY_SLOTS: readonly string[] = [
  '11:00 AM – 1:00 PM',
  '2:00 PM – 4:00 PM',
  '4:00 PM – 6:00 PM',
  '6:00 PM – 8:30 PM'
];

export const FULFILMENT_OPTIONS = [
  {
    value: 'Third-Party Courier Delivery',
    label: 'Third-Party Courier Delivery',
    detail: 'Booked via Rapido / courier app after UPI confirmation'
  },
  {
    value: 'Self Pick-Up / Arrange Your Own Delivery',
    label: 'Self Pick-Up / Own Delivery',
    detail: 'Collect directly from La Crème kitchen, Visakhapatnam'
  }
] as const;

type OrderFieldKey =
  | 'fulfilmentType'
  | 'deliveryDate'
  | 'deliverySlot'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'mapsLink'
  | 'flatFloorLandmark'
  | 'orderInstructions'
  | 'giftNote';

@Component({
  selector: 'app-lacreme-preorder',
  imports: [
    ReactiveFormsModule,
    LaCremeAddressPickerComponent,
    LaCremeBillBarComponent,
    LaCremeCustomCakeComponent,
    LaCremeKitchenControlsComponent
  ],
  templateUrl: './lacreme-preorder.html',
  styleUrl: './lacreme-preorder.scss'
})
export class LaCremePreorderComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly hostRef: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly kitchenStore = inject(LaCremeKitchenStore);

  protected readonly menuItems = computed<readonly BakeryMenuItem[]>(() =>
    this.kitchenStore.visibleMenuItems()
  );
  protected readonly deliverySlots: readonly string[] = DELIVERY_SLOTS;
  protected readonly fulfilmentOptions = FULFILMENT_OPTIONS;
  protected readonly contactConfig = signal<LaCremeContact | null>(null);
  protected readonly contactConfigError = signal('');

  protected readonly minDateIso = this.formatIsoDate(this.offsetDays(1));
  protected readonly maxDateIso = this.formatIsoDate(this.offsetDays(30));

  private readonly quantitiesMap = signal<Record<string, number>>({
    'signature-tasting-box': 1
  });
  protected readonly cartError = signal('');
  protected readonly submitError = signal('');
  protected readonly isSubmitting = signal(false);
  protected readonly confirmedOrder = signal<ConfirmedOrder | null>(null);
  protected readonly copiedUpi = signal(false);
  protected readonly selectedAddressLabel = signal<AddressLabel | ''>('');
  protected readonly checkoutStep = signal<'menu' | 'details'>('menu');
  protected readonly orderMode = signal<'menu' | 'custom-cake'>('menu');
  protected readonly kitchenControlsOpen = signal(this.detectKitchenRoute());

  private readonly honeypot = viewChild<ElementRef<HTMLInputElement>>('honeypot');
  private readonly confirmationCard = viewChild<ElementRef<HTMLElement>>('confirmationCard');

  protected readonly orderForm = this.fb.nonNullable.group({
    fulfilmentType: ['Third-Party Courier Delivery', Validators.required],
    deliveryDate: [this.minDateIso, Validators.required],
    deliverySlot: [DELIVERY_SLOTS[2], Validators.required],
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN), Validators.maxLength(320)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    mapsLink: ['', [this.conditionalMapsValidator()]],
    flatFloorLandmark: ['', [this.conditionalAddressValidator()]],
    orderInstructions: ['', [Validators.maxLength(300)]],
    giftNote: ['', [Validators.maxLength(300)]]
  });

  protected readonly selectedLines = computed<OrderedLineItem[]>(() => {
    const qtyMap = this.quantitiesMap();
    const dateIso = this.selectedDateIso() || this.minDateIso;
    const lines: OrderedLineItem[] = [];
    for (const item of this.menuItems()) {
      const rem = this.kitchenStore.itemRemainingForDate(dateIso, item.id);
      const maxAllowed = item.inStock && rem > 0 ? Math.min(item.maxQty > 0 ? item.maxQty : rem, rem) : 0;
      const qty = Math.min(qtyMap[item.id] ?? 0, maxAllowed);
      if (qty > 0) {
        lines.push({
          id: item.id,
          name: item.name,
          qty,
          unitPrice: item.priceInr,
          lineTotal: qty * item.priceInr
        });
      }
    }
    return lines;
  });

  protected readonly totalItemsCount = computed(() =>
    this.selectedLines().reduce((sum, line) => sum + line.qty, 0)
  );

  protected readonly totalInr = computed(() =>
    this.selectedLines().reduce((sum, line) => sum + line.lineTotal, 0)
  );

  protected readonly estimatedGatewayFeeSaved = computed(() =>
    Math.round(this.totalInr() * 0.05)
  );

  protected readonly selectedDateIso = signal(this.minDateIso);

  protected readonly totalRemainingForDate = computed(() =>
    this.kitchenStore.totalRemainingForDate(this.selectedDateIso() || this.minDateIso)
  );

  protected readonly availableItemsCount = computed(() =>
    this.kitchenStore.availableItemsCountForDate(this.selectedDateIso() || this.minDateIso)
  );

  protected readonly isDateFull = computed(() => this.totalRemainingForDate() <= 0);

  protected readonly selectedDateLabel = computed(() => {
    const iso = this.selectedDateIso() || this.minDateIso;
    return this.formatDisplayDate(iso);
  });

  protected readonly slotsBannerDateText = computed(() => {
    const iso = this.selectedDateIso() || this.minDateIso;
    if (iso === this.minDateIso) {
      return 'tomorrow';
    }
    return this.formatShortDate(iso);
  });

  ngOnInit(): void {
    this.setThemeMeta('#0B3B24');
    this.kitchenStore.loadFromServer();
    this.http.get<unknown>(LACREME_CONTACT_CONFIG_PATH).subscribe({
      next: (config) => {
        if (!isLaCremeContact(config)) {
          this.contactConfigError.set('Pre-order details are unavailable. Please contact the bakery.');
          return;
        }
        const contact = {
          ...config,
          ownerName: config.ownerName.trim(),
          greetingName: config.greetingName.trim(),
          upiPayee: config.upiPayee.trim()
        };
        this.contactConfig.set(contact);
        document.title = `La Crème by ${contact.ownerName} · After-Hours Pre-Orders`;
      },
      error: () => {
        this.contactConfigError.set('Pre-order details are unavailable. Please contact the bakery.');
      }
    });

    this.orderForm.controls.deliveryDate.valueChanges.subscribe((val) => {
      if (val) {
        this.selectedDateIso.set(val);
      }
    });

    this.orderForm.controls.fulfilmentType.valueChanges.subscribe(() => {
      this.orderForm.controls.mapsLink.updateValueAndValidity({ emitEvent: false });
      this.orderForm.controls.flatFloorLandmark.updateValueAndValidity({ emitEvent: false });
    });
  }

  protected isDeliverySelected(): boolean {
    return this.orderForm.controls.fulfilmentType.value === 'Third-Party Courier Delivery';
  }

  protected itemCap(item: BakeryMenuItem): number {
    return this.kitchenStore.itemCapForDate(this.selectedDateIso() || this.minDateIso, item.id);
  }

  protected itemRemaining(item: BakeryMenuItem): number {
    return this.kitchenStore.itemRemainingForDate(this.selectedDateIso() || this.minDateIso, item.id);
  }

  protected itemMaxSelectable(item: BakeryMenuItem): number {
    const rem = this.itemRemaining(item);
    if (!item.inStock || rem <= 0) {
      return 0;
    }
    return Math.min(item.maxQty > 0 ? item.maxQty : rem, rem);
  }

  protected isItemAvailable(item: BakeryMenuItem): boolean {
    return item.inStock && this.itemRemaining(item) > 0;
  }

  protected itemStockLabel(item: BakeryMenuItem): string {
    if (!item.inStock) {
      return item.stockNote ?? 'Sold out';
    }
    const rem = this.itemRemaining(item);
    const cap = this.itemCap(item);
    if (rem <= 0) {
      return `Sold out for ${this.slotsBannerDateText()}`;
    }
    const base = `${rem} of ${cap} left for ${this.slotsBannerDateText()}`;
    const note = item.stockNote && !item.stockNote.toLowerCase().includes('sold out') ? item.stockNote : '';
    return note ? `${base} · ${note}` : base;
  }

  protected quantityFor(itemId: string): number {
    return this.selectedLines().find((line) => line.id === itemId)?.qty ?? 0;
  }

  protected increment(item: BakeryMenuItem): void {
    const max = this.itemMaxSelectable(item);
    if (max <= 0) {
      return;
    }
    const current = this.quantityFor(item.id);
    if (current >= max) {
      return;
    }
    this.quantitiesMap.update((prev) => ({ ...prev, [item.id]: current + 1 }));
    this.cartError.set('');
  }

  protected decrement(item: BakeryMenuItem): void {
    const current = this.quantityFor(item.id);
    if (current <= 0) {
      return;
    }
    this.quantitiesMap.update((prev) => ({ ...prev, [item.id]: current - 1 }));
  }

  protected proceedToDetails(): void {
    if (this.isDateFull()) {
      this.cartError.set('All items are sold out for this date. Please check back later.');
      this.focusElement('#menu-heading', 'start');
      return;
    }
    if (this.selectedLines().length === 0) {
      this.cartError.set('Please select at least one bake from the menu above to continue.');
      this.focusElement('#menu-heading', 'start');
      return;
    }
    this.cartError.set('');
    this.submitError.set('');
    this.checkoutStep.set('details');
    setTimeout(() => this.focusElement('#details-heading', 'start'), 0);
  }

  protected backToMenu(): void {
    this.submitError.set('');
    this.checkoutStep.set('menu');
    setTimeout(() => this.focusElement('#menu-heading', 'start'), 0);
  }

  protected openCustomCake(): void {
    this.cartError.set('');
    this.submitError.set('');
    this.orderMode.set('custom-cake');
    setTimeout(() => this.focusElement('#cc-heading', 'start'), 0);
  }

  protected openSignatureMenu(): void {
    this.submitError.set('');
    this.orderMode.set('menu');
    setTimeout(() => this.focusElement('#menu-heading', 'start'), 0);
  }

  protected closeKitchenControls(): void {
    this.kitchenControlsOpen.set(false);
    this.submitError.set('');
    if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
      window.history.replaceState({}, '', '/lacreme');
    }
  }

  protected onAddressSelected(address: SavedDeliveryAddress): void {
    this.selectedAddressLabel.set(address.label);
    this.orderForm.patchValue({
      mapsLink: address.mapsLink,
      flatFloorLandmark: address.flatFloorLandmark
    });
    this.orderForm.controls.mapsLink.markAsDirty();
    this.orderForm.controls.flatFloorLandmark.markAsDirty();
  }

  protected menuItemById(id: string): BakeryMenuItem | undefined {
    return this.menuItems().find((item) => item.id === id);
  }

  protected formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: 0
    }).format(amount);
  }

  protected controlError(controlName: OrderFieldKey): string {
    const control = this.orderForm.controls[controlName];
    if (!control.touched || !control.errors) {
      return '';
    }
    switch (controlName) {
      case 'fullName':
        if (control.hasError('required')) return 'Please enter your full name.';
        if (control.hasError('minlength')) return 'Name must be at least 2 characters.';
        return 'Please enter a valid name.';
      case 'email':
        if (control.hasError('required')) return 'Please enter your email address for your order confirmation.';
        return 'Enter an email address in the format you@example.com.';
      case 'phone':
        if (control.hasError('required')) return 'Please enter your WhatsApp phone number.';
        return 'Enter a valid 10-digit WhatsApp number (e.g., +91 98765 43210).';
      case 'deliveryDate':
        return 'Please choose a pre-order date.';
      case 'deliverySlot':
        return 'Please choose a preferred time slot.';
      case 'mapsLink':
        if (control.hasError('required')) return 'Please paste your Google Maps location link for courier dispatch.';
        return 'Paste a valid Google Maps URL starting with https://.';
      case 'flatFloorLandmark':
        return 'Please enter your flat, floor, and nearest landmark.';
      case 'orderInstructions':
        return 'Order instructions must be 300 characters or fewer.';
      case 'giftNote':
        return 'Gift note must be 300 characters or fewer.';
      default:
        return 'Please check this field.';
    }
  }

  protected submitOrder(): void {
    if (this.isSubmitting()) {
      return;
    }
    const contact = this.contactConfig();
    if (!contact) {
      this.submitError.set('Pre-order details are unavailable. Please contact the bakery.');
      return;
    }

    if (this.isDateFull()) {
      this.submitError.set('All items are sold out for this date. Please choose another date.');
      this.focusElement('#lc-date');
      return;
    }

    const lines = this.selectedLines();
    if (lines.length === 0) {
      this.cartError.set('Please select at least one bake from the menu above to reserve a slot.');
      this.checkoutStep.set('menu');
      setTimeout(() => this.focusElement('#menu-heading', 'start'), 0);
      return;
    }

    const targetDate = this.orderForm.controls.deliveryDate.value || this.minDateIso;
    for (const line of lines) {
      if (line.qty > this.kitchenStore.itemRemainingForDate(targetDate, line.id)) {
        this.cartError.set(`Only ${this.kitchenStore.itemRemainingForDate(targetDate, line.id)} left for ${line.name} on the selected date.`);
        this.checkoutStep.set('menu');
        setTimeout(() => this.focusElement('#menu-heading', 'start'), 0);
        return;
      }
    }

    if (this.orderForm.invalid) {
      this.orderForm.markAllAsTouched();
      this.focusFirstInvalidField();
      return;
    }

    this.isSubmitting.set(true);
    this.cartError.set('');
    this.submitError.set('');

    const raw = this.orderForm.getRawValue();
    const orderId = this.generateOrderId(raw.deliveryDate);
    const total = this.totalInr();
    const deliveryDateLabel = this.formatDisplayDate(raw.deliveryDate);
    const deliveryDateSlot = `${deliveryDateLabel} · ${raw.deliverySlot}`;
    const itemsList = lines.map(
      (line) => `${line.name} × ${line.qty} (₹${this.formatInr(line.lineTotal)})`
    );
    const itemsSummary = itemsList.join(', ');
    const isDelivery = raw.fulfilmentType === 'Third-Party Courier Delivery';
    const addressLabel = isDelivery ? this.selectedAddressLabel() : '';
    const mapsLink = isDelivery ? raw.mapsLink.trim() : '';
    const flatFloor = isDelivery ? raw.flatFloorLandmark.trim() : 'Self Pick-Up at La Crème, Visakhapatnam';
    const orderInstructions = raw.orderInstructions.trim();
    const giftNote = raw.giftNote.trim();

    const payload = {
      tenantId: LACREME_TENANT_ID,
      submittedAt: new Date().toISOString(),
      sourcePage: window.location.pathname || '/lacreme',
      fields: {
        order_type: 'standard-preorder',
        order_id: orderId,
        full_name: raw.fullName.trim(),
        email: raw.email.trim(),
        phone: raw.phone.trim(),
        fulfilment_type: raw.fulfilmentType,
        delivery_date: raw.deliveryDate,
        delivery_slot: raw.deliverySlot,
        delivery_date_slot: deliveryDateSlot,
        items: itemsList,
        items_summary: itemsSummary,
        items_json: JSON.stringify(lines),
        total_inr: total,
        address_label: addressLabel,
        maps_link: mapsLink,
        flat_floor_landmark: flatFloor,
        order_instructions: orderInstructions,
        gift_note: giftNote,
        _hp: this.honeypot()?.nativeElement.value ?? ''
      }
    };

    const whatsappUrl = this.buildWhatsappUrl({
      orderId,
      customerName: raw.fullName.trim(),
      itemsSummary,
      totalInr: total,
      deliveryDateSlot,
      fulfilmentType: raw.fulfilmentType,
      mapsLink,
      flatFloor,
      orderInstructions,
      giftNote
    }, contact);

    this.http.post<{ leadId?: string; duplicate?: boolean }>('/api/leads', payload).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        this.kitchenStore.recordOrderBookings(raw.deliveryDate, lines);
        this.confirmedOrder.set({
          orderId,
          leadId: res.leadId ?? orderId,
          customerName: raw.fullName.trim(),
          email: raw.email.trim(),
          phone: raw.phone.trim(),
          fulfilmentType: raw.fulfilmentType,
          deliveryDateLabel,
          deliverySlot: raw.deliverySlot,
          addressLabel,
          mapsLink,
          flatFloorLandmark: flatFloor,
          orderInstructions,
          giftNote,
          items: lines,
          totalInr: total,
          whatsappUrl
        });
        setTimeout(() => {
          const card = this.confirmationCard()?.nativeElement;
          card?.focus();
          card?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        }, 0);
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        if (err.status === 409) {
          this.kitchenStore.loadFromServer();
        }
        this.submitError.set(this.errorMessageFor(err));
      }
    });
  }

  protected copyUpiNumber(): void {
    const contact = this.contactConfig();
    if (!contact) {
      this.submitError.set('Pre-order details are unavailable. Please contact the bakery.');
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(contact.upiNumber).then(() => {
        this.copiedUpi.set(true);
        setTimeout(() => this.copiedUpi.set(false), 2500);
      }).catch(() => {
        this.copiedUpi.set(false);
      });
    }
  }

  protected startNewOrder(): void {
    this.confirmedOrder.set(null);
    this.orderMode.set('menu');
    this.checkoutStep.set('menu');
    this.submitError.set('');
    this.cartError.set('');
    this.copiedUpi.set(false);
    const firstAvailable = this.menuItems().find((item) => this.isItemAvailable(item));
    this.quantitiesMap.set(firstAvailable ? { [firstAvailable.id]: 1 } : {});
    this.orderForm.patchValue({
      orderInstructions: '',
      giftNote: ''
    });
    this.orderForm.markAsUntouched();
    const hp = this.honeypot();
    if (hp) {
      hp.nativeElement.value = '';
    }
  }

  private buildWhatsappUrl(params: {
    orderId: string;
    customerName: string;
    itemsSummary: string;
    totalInr: number;
    deliveryDateSlot: string;
    fulfilmentType: string;
    mapsLink: string;
    flatFloor: string;
    orderInstructions: string;
    giftNote: string;
  }, contact: LaCremeContact): string {
    const lines = [
      `Hi ${contact.greetingName}! I just reserved a La Crème pre-order and am sharing my UPI payment screenshot.`,
      '',
      `Order ID: ${params.orderId}`,
      `Name: ${params.customerName}`,
      `Items: ${params.itemsSummary}`,
      `Total: ₹${this.formatInr(params.totalInr)}`,
      `Date & Slot: ${params.deliveryDateSlot}`,
      params.fulfilmentType === 'Third-Party Courier Delivery'
        ? `Maps Link: ${params.mapsLink}${params.flatFloor ? ` (${params.flatFloor})` : ''}`
        : 'Fulfilment: Self Pick-Up / Arrange Own Delivery'
    ];
    if (params.orderInstructions) {
      lines.push(`Instructions: ${params.orderInstructions}`);
    }
    if (params.giftNote) {
      lines.push(`Gift Note: ${params.giftNote}`);
    }
    return `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  private conditionalMapsValidator() {
    return (control: AbstractControl): ValidationErrors | null => {
      if (this.orderForm?.controls.fulfilmentType.value !== 'Third-Party Courier Delivery') {
        return null;
      }
      const value = String(control.value ?? '').trim();
      if (!value) {
        return { required: true };
      }
      return MAPS_URL_PATTERN.test(value) ? null : { pattern: true };
    };
  }

  private conditionalAddressValidator() {
    return (control: AbstractControl): ValidationErrors | null => {
      if (this.orderForm?.controls.fulfilmentType.value !== 'Third-Party Courier Delivery') {
        return null;
      }
      const value = String(control.value ?? '').trim();
      return value.length >= 4 ? null : { required: true };
    };
  }

  private generateOrderId(deliveryDateIso: string): string {
    const compactDate = (deliveryDateIso || this.minDateIso).replace(/-/g, '');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `LC-${compactDate}-${suffix}`;
  }

  private detectKitchenRoute(): boolean {
    try {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      return path.endsWith('/lacreme/kitchen');
    } catch {
      return false;
    }
  }

  private offsetDays(days: number): Date {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d;
  }

  private formatIsoDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private formatDisplayDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  private formatShortDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short'
    });
  }

  private focusFirstInvalidField(): void {
    const fieldOrder: Array<{ key: OrderFieldKey; id: string }> = [
      { key: 'deliveryDate', id: '#lc-date' },
      { key: 'fullName', id: '#lc-name' },
      { key: 'email', id: '#lc-email' },
      { key: 'phone', id: '#lc-phone' },
      { key: 'mapsLink', id: '#lc-maps' },
      { key: 'flatFloorLandmark', id: '#lc-flat' },
      { key: 'giftNote', id: '#lc-gift' }
    ];
    for (const item of fieldOrder) {
      if (this.orderForm.controls[item.key].invalid) {
        this.focusElement(item.id);
        return;
      }
    }
  }

  private focusElement(selector: string, block: ScrollLogicalPosition = 'center'): void {
    const el = this.hostRef.nativeElement.querySelector(selector) as HTMLElement | null;
    el?.focus();
    el?.scrollIntoView?.({ behavior: 'smooth', block });
  }

  private setThemeMeta(color: string): void {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.content = color;
    }
  }

  private errorMessageFor(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'Could not reach the pre-order server. Make sure the local OrchBiz Lead API is running and try again.';
    }
    if (error.status === 400) {
      return 'Some order details need attention. Please review the highlighted fields and try again.';
    }
    if (error.status === 403) {
      return 'Pre-orders for La Crème are not enabled on this API yet. Register tenant "lacreme" first.';
    }
    if (error.status === 409) {
      const code = typeof error.error === 'object' && error.error !== null ? (error.error as { error?: string }).error : '';
      if (code === 'kitchen_price_mismatch') {
        return 'Menu prices were just updated by the kitchen. We refreshed the menu. Please review your total and try again.';
      }
      if (code === 'kitchen_item_unavailable') {
        return 'One of your selected items is no longer available. We refreshed the menu. Please update your cart.';
      }
      return 'Remaining daily stock just changed for this date. We refreshed the live menu. Please adjust your quantities and try again.';
    }
    if (error.status === 429) {
      return 'Too many requests in a short time. Please wait a moment and try again.';
    }
    return 'Something went wrong while reserving your slot. Please try again in a moment.';
  }
}
