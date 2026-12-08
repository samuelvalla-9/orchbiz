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
import {
  BakeryCoupon,
  LaCremeCouponsComponent
} from './lacreme-coupons/lacreme-coupons';

export interface BakeryMenuItem {
  id: string;
  name: string;
  description: string;
  priceInr: number;
  badge: string;
  tag?: string;
  inStock: boolean;
  maxQty: number;
  stockNote?: string;
}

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
  subtotalInr: number;
  couponCode: string;
  discountInr: number;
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
export const LACREME_DAILY_SLOT_CAPACITY = 10;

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

const INITIAL_MENU: readonly BakeryMenuItem[] = [
  {
    id: 'christmas-special-box',
    name: 'Christmas Special Box',
    description:
      'Limited festive gold tin with spiced plum cake squares, chocolate-dipped shortbread & signature brownie bites.',
    priceInr: 1250,
    badge: 'Christmas Special',
    inStock: true,
    maxQty: 4,
    stockNote: 'Only 3 tins left for tomorrow'
  },
  {
    id: 'the-brookie',
    name: 'The Brookie',
    description:
      'The perfect fusion of a fudgy Belgian brownie and a gooey chocolate-chip cookie, baked in our gold tin.',
    priceInr: 850,
    badge: 'Bestseller',
    inStock: true,
    maxQty: 5
  },
  {
    id: 'classic-nutella-scoopie',
    name: 'Classic Nutella Scoopie',
    description:
      'Warm chocolate-chip cookie tub generously stuffed with molten Nutella — crafted for effortless scooping.',
    priceInr: 850,
    badge: 'Popular',
    inStock: true,
    maxQty: 5
  },
  {
    id: 'matilda-cake',
    name: 'Matilda Cake',
    description:
      'Decadent triple-layer Belgian dark chocolate fudge cake drenched in glossy silk ganache.',
    priceInr: 680,
    badge: 'Fan Favourite',
    inStock: true,
    maxQty: 5
  },
  {
    id: 'red-velvet-cookie-tin',
    name: 'Red Velvet Cookie Tin',
    description:
      'A velvety cocoa cookie baked with a luscious cream-cheese centre in a keepsake gift tin.',
    priceInr: 850,
    badge: 'Signature',
    inStock: true,
    maxQty: 4
  },
  {
    id: 'kinder-bueno-tub',
    name: 'Kinder Bueno Tub',
    description:
      'Hazelnut-praline cookie skillet topped with crispy Kinder Bueno chunks and roasted hazelnut drizzle.',
    priceInr: 999,
    badge: 'Out of Stock',
    inStock: false,
    maxQty: 0,
    stockNote: 'Sold out for tomorrow’s bake'
  }
];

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
  imports: [ReactiveFormsModule, LaCremeCouponsComponent, LaCremeAddressPickerComponent, LaCremeBillBarComponent],
  templateUrl: './lacreme-preorder.html',
  styleUrl: './lacreme-preorder.scss'
})
export class LaCremePreorderComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly hostRef: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly menuItems: readonly BakeryMenuItem[] = INITIAL_MENU;
  protected readonly deliverySlots: readonly string[] = DELIVERY_SLOTS;
  protected readonly fulfilmentOptions = FULFILMENT_OPTIONS;
  protected readonly slotCapacity = LACREME_DAILY_SLOT_CAPACITY;
  protected readonly contactConfig = signal<LaCremeContact | null>(null);
  protected readonly contactConfigError = signal('');

  protected readonly minDateIso = this.formatIsoDate(this.offsetDays(1));
  protected readonly maxDateIso = this.formatIsoDate(this.offsetDays(30));

  private readonly quantitiesMap = signal<Record<string, number>>({
    'christmas-special-box': 1
  });
  private readonly bookedCountByDate = signal<Record<string, number>>({});
  protected readonly cartError = signal('');
  protected readonly submitError = signal('');
  protected readonly isSubmitting = signal(false);
  protected readonly confirmedOrder = signal<ConfirmedOrder | null>(null);
  protected readonly copiedUpi = signal(false);
  protected readonly appliedCoupon = signal<BakeryCoupon | null>(null);
  protected readonly billExpanded = signal(false);
  protected readonly selectedAddressLabel = signal<AddressLabel | ''>('');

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
    const lines: OrderedLineItem[] = [];
    for (const item of this.menuItems) {
      const qty = item.inStock ? (qtyMap[item.id] ?? 0) : 0;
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

  protected readonly subtotalInr = computed(() =>
    this.selectedLines().reduce((sum, line) => sum + line.lineTotal, 0)
  );

  protected readonly discountInr = computed(() => {
    const coupon = this.appliedCoupon();
    const subtotal = this.subtotalInr();
    if (!coupon || subtotal < coupon.minOrderInr) {
      return 0;
    }
    return Math.min(coupon.discountInr, subtotal);
  });

  protected readonly totalInr = computed(() =>
    Math.max(0, this.subtotalInr() - this.discountInr())
  );

  protected readonly estimatedGatewayFeeSaved = computed(() =>
    Math.round(this.subtotalInr() * 0.05)
  );

  protected readonly selectedDateIso = signal(this.minDateIso);

  protected readonly slotsRemaining = computed(() => {
    const date = this.selectedDateIso() || this.minDateIso;
    const baseRemaining = this.baseSlotsForDate(date);
    const localBooked = this.bookedCountByDate()[date] ?? 0;
    return Math.max(1, baseRemaining - localBooked);
  });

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
        document.title = `La Crème by ${contact.ownerName} · Christmas Pre-Order`;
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

  protected quantityFor(itemId: string): number {
    return this.quantitiesMap()[itemId] ?? 0;
  }

  protected increment(item: BakeryMenuItem): void {
    if (!item.inStock) {
      return;
    }
    const current = this.quantityFor(item.id);
    if (current >= item.maxQty) {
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
    const coupon = this.appliedCoupon();
    if (coupon && this.subtotalInr() < coupon.minOrderInr) {
      this.appliedCoupon.set(null);
    }
  }

  protected onCouponChange(coupon: BakeryCoupon | null): void {
    this.appliedCoupon.set(coupon);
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

  protected toggleBillDetails(): void {
    this.billExpanded.update((open) => !open);
  }

  protected menuItemById(id: string): BakeryMenuItem | undefined {
    return this.menuItems.find((item) => item.id === id);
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

    const lines = this.selectedLines();
    if (lines.length === 0) {
      this.cartError.set('Please select at least one bake from the menu above to reserve a slot.');
      this.focusElement('#menu-heading');
      return;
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
    const subtotal = this.subtotalInr();
    const discount = this.discountInr();
    const couponCode = discount > 0 ? (this.appliedCoupon()?.code ?? '') : '';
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
        subtotal_inr: subtotal,
        coupon_code: couponCode,
        discount_inr: discount,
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
      couponCode,
      discountInr: discount,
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
        this.bookedCountByDate.update((prev) => ({
          ...prev,
          [raw.deliveryDate]: (prev[raw.deliveryDate] ?? 0) + 1
        }));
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
          subtotalInr: subtotal,
          couponCode,
          discountInr: discount,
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
    this.submitError.set('');
    this.cartError.set('');
    this.copiedUpi.set(false);
    this.appliedCoupon.set(null);
    this.billExpanded.set(false);
    this.quantitiesMap.set({ 'christmas-special-box': 1 });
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
    couponCode: string;
    discountInr: number;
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
      params.couponCode && params.discountInr > 0
        ? `Coupon: ${params.couponCode} (-₹${this.formatInr(params.discountInr)})`
        : '',
      `Total: ₹${this.formatInr(params.totalInr)}`,
      `Date & Slot: ${params.deliveryDateSlot}`,
      params.fulfilmentType === 'Third-Party Courier Delivery'
        ? `Maps Link: ${params.mapsLink}${params.flatFloor ? ` (${params.flatFloor})` : ''}`
        : 'Fulfilment: Self Pick-Up / Arrange Own Delivery'
    ].filter((line, idx) => line !== '' || idx === 1);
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

  private baseSlotsForDate(dateIso: string): number {
    if (dateIso === this.minDateIso) {
      return 6;
    }
    if (dateIso.endsWith('-12-24') || dateIso.endsWith('-12-25')) {
      return 3;
    }
    return 8;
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

  private focusElement(selector: string): void {
    const el = this.hostRef.nativeElement.querySelector(selector) as HTMLElement | null;
    el?.focus();
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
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
    if (error.status === 429) {
      return 'Too many requests in a short time. Please wait a moment and try again.';
    }
    return 'Something went wrong while reserving your slot. Please try again in a moment.';
  }
}
