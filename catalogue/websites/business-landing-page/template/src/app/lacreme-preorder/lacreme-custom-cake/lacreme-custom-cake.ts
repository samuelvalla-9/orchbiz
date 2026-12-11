import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  ElementRef,
  inject,
  input,
  output,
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

import type { LaCremeContact } from '../lacreme-preorder';

export interface ConfirmedCustomCakeEnquiry {
  enquiryId: string;
  leadId: string;
  customerName: string;
  email: string;
  phone: string;
  occasion: string;
  cakeWeight: string;
  tiers: string;
  flavour: string;
  dietary: string;
  eventDateLabel: string;
  deliverySlot: string;
  fulfilmentType: string;
  cakeMessage: string;
  designDescription: string;
  budgetRange: string;
  referenceLink: string;
  whatsappUrl: string;
}

export const CUSTOM_CAKE_OCCASIONS: readonly string[] = [
  'Birthday',
  'Wedding / Engagement',
  'Anniversary',
  'Baby Shower',
  'Corporate / Event',
  'Other Celebration'
];

export const CUSTOM_CAKE_WEIGHTS: readonly string[] = [
  '1 kg (Serves ~8-10)',
  '1.5 kg (Serves ~12-15)',
  '2 kg (Serves ~18-22)',
  '3 kg (Serves ~28-32)',
  '4+ kg / Large Event'
];

export const CUSTOM_CAKE_TIERS: readonly string[] = [
  'Single Tier',
  '2 Tiers',
  '3 Tiers',
  '4+ Tiers'
];

export const CUSTOM_CAKE_CUSTOM_FLAVOUR = 'Custom / Discuss with Baker';

export const CUSTOM_CAKE_FLAVOURS: readonly string[] = [
  'Belgian Dark Chocolate',
  'Chocolate Truffle / Ganache',
  'Nutella Hazelnut',
  'Red Velvet Cream Cheese',
  'Lotus Biscoff',
  'Vanilla Berry / Fresh Fruit',
  CUSTOM_CAKE_CUSTOM_FLAVOUR
];

export const CUSTOM_CAKE_DIETARY: readonly string[] = [
  'Eggless (100% Vegetarian)',
  'Eggless - Less Sweet',
  'Eggless - Nut-Free',
  'Other (mention in description)'
];

export const CUSTOM_CAKE_BUDGETS: readonly string[] = [
  'Open / Need Quote',
  'Under ₹2,000',
  '₹2,000 - ₹3,500',
  '₹3,500 - ₹6,000',
  '₹6,000+'
];

export const CUSTOM_CAKE_FULFILMENT_OPTIONS = [
  {
    value: 'Self Pick-Up / Arrange Your Own Delivery',
    label: 'Self Pick-Up / Own Car Delivery',
    detail: 'Recommended for tiered & delicate custom cakes (Visakhapatnam)'
  },
  {
    value: 'Third-Party Courier Delivery',
    label: 'Third-Party Courier Delivery',
    detail: 'Best for single-tier cakes; courier fee paid directly to rider'
  }
] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9()\s-]{10,18}$/;
const HTTP_URL_PATTERN = /^https?:\/\/.+/i;

type CustomCakeFieldKey =
  | 'occasion'
  | 'cakeWeight'
  | 'tiers'
  | 'flavour'
  | 'customFlavour'
  | 'dietary'
  | 'eventDate'
  | 'deliverySlot'
  | 'fulfilmentType'
  | 'cakeMessage'
  | 'designDescription'
  | 'budgetRange'
  | 'referenceLink'
  | 'fullName'
  | 'email'
  | 'phone';

@Component({
  selector: 'app-lacreme-custom-cake',
  imports: [ReactiveFormsModule],
  templateUrl: './lacreme-custom-cake.html',
  styleUrl: './lacreme-custom-cake.scss'
})
export class LaCremeCustomCakeComponent {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly hostRef: ElementRef<HTMLElement> = inject(ElementRef);

  readonly contact = input.required<LaCremeContact>();
  readonly deliverySlots = input.required<readonly string[]>();
  readonly backToMenu = output<void>();

  protected readonly occasions = CUSTOM_CAKE_OCCASIONS;
  protected readonly weights = CUSTOM_CAKE_WEIGHTS;
  protected readonly tierOptions = CUSTOM_CAKE_TIERS;
  protected readonly flavours = CUSTOM_CAKE_FLAVOURS;
  protected readonly dietaryOptions = CUSTOM_CAKE_DIETARY;
  protected readonly budgetOptions = CUSTOM_CAKE_BUDGETS;
  protected readonly fulfilmentOptions = CUSTOM_CAKE_FULFILMENT_OPTIONS;

  protected readonly minDateIso = this.formatIsoDate(this.offsetDays(1));
  protected readonly maxDateIso = this.formatIsoDate(this.offsetDays(90));
  private readonly defaultEventDateIso = this.formatIsoDate(this.offsetDays(3));

  protected readonly isSubmitting = signal(false);
  protected readonly submitError = signal('');
  protected readonly confirmedEnquiry = signal<ConfirmedCustomCakeEnquiry | null>(null);

  private readonly honeypot = viewChild<ElementRef<HTMLInputElement>>('honeypot');
  private readonly confirmationCard = viewChild<ElementRef<HTMLElement>>('confirmationCard');

  protected readonly enquiryForm = this.fb.nonNullable.group({
    occasion: [CUSTOM_CAKE_OCCASIONS[0], Validators.required],
    cakeWeight: [CUSTOM_CAKE_WEIGHTS[0], Validators.required],
    tiers: [CUSTOM_CAKE_TIERS[0], Validators.required],
    flavour: [CUSTOM_CAKE_FLAVOURS[0], Validators.required],
    customFlavour: ['', [Validators.maxLength(120)]],
    dietary: [CUSTOM_CAKE_DIETARY[0], Validators.required],
    eventDate: [this.defaultEventDateIso, Validators.required],
    deliverySlot: ['4:00 PM – 6:00 PM', Validators.required],
    fulfilmentType: [CUSTOM_CAKE_FULFILMENT_OPTIONS[0].value, Validators.required],
    cakeMessage: ['', [Validators.maxLength(120)]],
    designDescription: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(800)]],
    budgetRange: [CUSTOM_CAKE_BUDGETS[0]],
    referenceLink: ['', [this.optionalUrlValidator()]],
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN), Validators.maxLength(320)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]]
  });

  protected controlError(controlName: CustomCakeFieldKey): string {
    const control = this.enquiryForm.controls[controlName];
    if (!control.touched || !control.errors) {
      return '';
    }
    switch (controlName) {
      case 'occasion':
        return 'Please choose an occasion.';
      case 'cakeWeight':
        return 'Please choose a cake weight.';
      case 'tiers':
        return 'Please choose the number of tiers.';
      case 'flavour':
        return 'Please choose a flavour preference.';
      case 'customFlavour':
        return 'Custom flavour must be 120 characters or fewer.';
      case 'dietary':
        return 'Please choose a dietary preference.';
      case 'eventDate':
        return 'Please choose your delivery or pick-up date.';
      case 'deliverySlot':
        return 'Please choose a preferred time slot.';
      case 'cakeMessage':
        return 'Message on cake must be 120 characters or fewer.';
      case 'designDescription':
        if (control.hasError('required')) return 'Please describe your cake design, theme, or colours.';
        if (control.hasError('minlength')) return 'Please add at least 10 characters so our baker understands your idea.';
        return 'Design description must be 800 characters or fewer.';
      case 'referenceLink':
        return 'Please enter a valid link starting with https:// (or leave blank and share photos on WhatsApp).';
      case 'fullName':
        if (control.hasError('required')) return 'Please enter your full name.';
        if (control.hasError('minlength')) return 'Name must be at least 2 characters.';
        return 'Please enter a valid name.';
      case 'email':
        if (control.hasError('required')) return 'Please enter your email address for your enquiry summary.';
        return 'Enter an email address in the format you@example.com.';
      case 'phone':
        if (control.hasError('required')) return 'Please enter your WhatsApp phone number.';
        return 'Enter a valid 10-digit WhatsApp number (e.g., +91 98765 43210).';
      default:
        return 'Please check this field.';
    }
  }

  protected submitEnquiry(): void {
    if (this.isSubmitting()) {
      return;
    }
    if (this.enquiryForm.invalid) {
      this.enquiryForm.markAllAsTouched();
      this.focusFirstInvalidField();
      return;
    }

    this.isSubmitting.set(true);
    this.submitError.set('');

    const raw = this.enquiryForm.getRawValue();
    const enquiryId = this.generateEnquiryId(raw.eventDate);
    const eventDateLabel = this.formatDisplayDate(raw.eventDate);
    const eventDateSlot = `${eventDateLabel} · ${raw.deliverySlot}`;
    const customFlavour = raw.customFlavour.trim();
    const resolvedFlavour =
      raw.flavour === CUSTOM_CAKE_CUSTOM_FLAVOUR && customFlavour
        ? customFlavour
        : raw.flavour;
    const cakeMessage = raw.cakeMessage.trim();
    const designDescription = raw.designDescription.trim();
    const referenceLink = raw.referenceLink.trim();
    const itemsSummary = `Custom Cake Enquiry · ${raw.occasion} · ${raw.tiers} · ${raw.cakeWeight} · ${resolvedFlavour}`;

    const payload = {
      tenantId: 'lacreme',
      submittedAt: new Date().toISOString(),
      sourcePage: window.location.pathname || '/lacreme',
      fields: {
        order_type: 'custom-cake',
        order_id: enquiryId,
        full_name: raw.fullName.trim(),
        email: raw.email.trim(),
        phone: raw.phone.trim(),
        fulfilment_type: raw.fulfilmentType,
        delivery_date: raw.eventDate,
        delivery_slot: raw.deliverySlot,
        delivery_date_slot: eventDateSlot,
        items_summary: itemsSummary,
        total_inr: 0,
        occasion: raw.occasion,
        cake_weight: raw.cakeWeight,
        cake_tiers: raw.tiers,
        cake_flavour: resolvedFlavour,
        dietary_preference: raw.dietary,
        cake_message: cakeMessage,
        design_description: designDescription,
        budget_range: raw.budgetRange,
        reference_link: referenceLink,
        _hp: this.honeypot()?.nativeElement.value ?? ''
      }
    };

    const whatsappUrl = this.buildWhatsappUrl({
      enquiryId,
      customerName: raw.fullName.trim(),
      occasion: raw.occasion,
      tiers: raw.tiers,
      cakeWeight: raw.cakeWeight,
      flavour: resolvedFlavour,
      dietary: raw.dietary,
      eventDateSlot,
      fulfilmentType: raw.fulfilmentType,
      cakeMessage,
      designDescription,
      budgetRange: raw.budgetRange,
      referenceLink
    });

    this.http.post<{ leadId?: string; duplicate?: boolean }>('/api/leads', payload).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        this.confirmedEnquiry.set({
          enquiryId,
          leadId: res.leadId ?? enquiryId,
          customerName: raw.fullName.trim(),
          email: raw.email.trim(),
          phone: raw.phone.trim(),
          occasion: raw.occasion,
          cakeWeight: raw.cakeWeight,
          tiers: raw.tiers,
          flavour: resolvedFlavour,
          dietary: raw.dietary,
          eventDateLabel,
          deliverySlot: raw.deliverySlot,
          fulfilmentType: raw.fulfilmentType,
          cakeMessage,
          designDescription,
          budgetRange: raw.budgetRange,
          referenceLink,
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

  protected isCustomFlavourSelected(): boolean {
    return this.enquiryForm.controls.flavour.value === CUSTOM_CAKE_CUSTOM_FLAVOUR;
  }

  protected startAnotherEnquiry(): void {
    this.confirmedEnquiry.set(null);
    this.submitError.set('');
    this.enquiryForm.patchValue({
      customFlavour: '',
      cakeMessage: '',
      designDescription: '',
      referenceLink: ''
    });
    this.enquiryForm.markAsUntouched();
    const hp = this.honeypot();
    if (hp) {
      hp.nativeElement.value = '';
    }
  }

  private buildWhatsappUrl(params: {
    enquiryId: string;
    customerName: string;
    occasion: string;
    tiers: string;
    cakeWeight: string;
    flavour: string;
    dietary: string;
    eventDateSlot: string;
    fulfilmentType: string;
    cakeMessage: string;
    designDescription: string;
    budgetRange: string;
    referenceLink: string;
  }): string {
    const contact = this.contact();
    const lines = [
      `Hi ${contact.greetingName}! I just submitted a Custom Celebration Cake enquiry on La Crème and am sharing my reference photos below.`,
      '',
      `Enquiry ID: ${params.enquiryId}`,
      `Name: ${params.customerName}`,
      `Occasion: ${params.occasion}`,
      `Event Date & Slot: ${params.eventDateSlot}`,
      `Size & Tiers: ${params.tiers} · ${params.cakeWeight}`,
      `Flavour: ${params.flavour}`,
      `Dietary: ${params.dietary}`,
      `Fulfilment: ${params.fulfilmentType}`
    ];
    if (params.cakeMessage) {
      lines.push(`Message on Cake: ${params.cakeMessage}`);
    }
    lines.push(`Design Notes: ${params.designDescription}`);
    if (params.budgetRange) {
      lines.push(`Budget: ${params.budgetRange}`);
    }
    if (params.referenceLink) {
      lines.push(`Inspiration Link: ${params.referenceLink}`);
    }
    lines.push('', 'Sharing my reference cake photos below:');
    return `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  private optionalUrlValidator() {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = String(control.value ?? '').trim();
      if (!value) {
        return null;
      }
      return HTTP_URL_PATTERN.test(value) ? null : { pattern: true };
    };
  }

  private generateEnquiryId(eventDateIso: string): string {
    const compactDate = (eventDateIso || this.defaultEventDateIso).replace(/-/g, '');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `LCC-${compactDate}-${suffix}`;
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

  private focusFirstInvalidField(): void {
    const fieldOrder: Array<{ key: CustomCakeFieldKey; id: string }> = [
      { key: 'occasion', id: '#cc-occasion' },
      { key: 'cakeWeight', id: '#cc-weight' },
      { key: 'tiers', id: '#cc-tiers' },
      { key: 'flavour', id: '#cc-flavour' },
      { key: 'customFlavour', id: '#cc-custom-flavour' },
      { key: 'dietary', id: '#cc-dietary' },
      { key: 'eventDate', id: '#cc-date' },
      { key: 'cakeMessage', id: '#cc-message' },
      { key: 'designDescription', id: '#cc-design' },
      { key: 'referenceLink', id: '#cc-ref-link' },
      { key: 'fullName', id: '#cc-name' },
      { key: 'email', id: '#cc-email' },
      { key: 'phone', id: '#cc-phone' }
    ];
    for (const item of fieldOrder) {
      if (this.enquiryForm.controls[item.key].invalid) {
        const el = this.hostRef.nativeElement.querySelector(item.id) as HTMLElement | null;
        el?.focus();
        el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
  }

  private errorMessageFor(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'Could not reach the pre-order server. Please check your connection and try again.';
    }
    if (error.status === 400) {
      return 'Some cake enquiry details need attention. Please review the highlighted fields and try again.';
    }
    if (error.status === 403) {
      return 'Custom cake enquiries for La Crème are not enabled on this API yet.';
    }
    if (error.status === 429) {
      return 'Too many requests in a short time. Please wait a moment and try again.';
    }
    return 'Something went wrong while sending your enquiry. Please try again in a moment.';
  }
}
