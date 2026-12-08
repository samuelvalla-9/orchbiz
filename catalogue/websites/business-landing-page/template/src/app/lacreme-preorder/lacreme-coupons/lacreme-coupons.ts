import { Component, computed, input, output, signal } from '@angular/core';

export interface BakeryCoupon {
  code: string;
  title: string;
  description: string;
  discountInr: number;
  minOrderInr: number;
}

export const LACREME_COUPONS: readonly BakeryCoupon[] = [
  {
    code: 'XMAS100',
    title: '₹100 OFF Festive Pre-Order',
    description: 'Valid on Christmas pre-orders of ₹1,500 or more.',
    discountInr: 100,
    minOrderInr: 1500
  },
  {
    code: 'FIRST50',
    title: '₹50 OFF Welcome Treat',
    description: 'Flat ₹50 off on any direct UPI pre-order — no minimum.',
    discountInr: 50,
    minOrderInr: 0
  }
];

@Component({
  selector: 'app-lacreme-coupons',
  templateUrl: './lacreme-coupons.html',
  styleUrl: './lacreme-coupons.scss'
})
export class LaCremeCouponsComponent {
  readonly subtotalInr = input.required<number>();
  readonly appliedCoupon = input<BakeryCoupon | null>(null);
  readonly couponChange = output<BakeryCoupon | null>();

  protected readonly coupons: readonly BakeryCoupon[] = LACREME_COUPONS;
  protected readonly drawerOpen = signal(false);
  protected readonly codeInput = signal('');
  protected readonly codeError = signal('');

  protected readonly activeDiscount = computed(() => {
    const coupon = this.appliedCoupon();
    if (!coupon || this.subtotalInr() < coupon.minOrderInr) {
      return 0;
    }
    return Math.min(coupon.discountInr, this.subtotalInr());
  });

  protected toggleDrawer(): void {
    this.drawerOpen.update((open) => !open);
    this.codeError.set('');
  }

  protected onCodeInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.codeInput.set(value.toUpperCase());
    this.codeError.set('');
  }

  protected applyTypedCode(): void {
    const normalized = this.codeInput().trim().toUpperCase();
    if (!normalized) {
      this.codeError.set('Enter a coupon code to apply.');
      return;
    }
    const found = this.coupons.find((c) => c.code === normalized);
    if (!found) {
      this.codeError.set(`Coupon "${normalized}" is not valid. Try XMAS100 or FIRST50.`);
      return;
    }
    this.selectCoupon(found);
  }

  protected selectCoupon(coupon: BakeryCoupon): void {
    if (this.subtotalInr() < coupon.minOrderInr) {
      const diff = coupon.minOrderInr - this.subtotalInr();
      this.codeError.set(
        `Add ₹${this.formatInr(diff)} more to unlock ${coupon.code} (min ₹${this.formatInr(coupon.minOrderInr)}).`
      );
      return;
    }
    this.codeError.set('');
    this.codeInput.set(coupon.code);
    this.couponChange.emit(coupon);
    this.drawerOpen.set(false);
  }

  protected removeCoupon(): void {
    this.codeInput.set('');
    this.codeError.set('');
    this.couponChange.emit(null);
  }

  protected isEligible(coupon: BakeryCoupon): boolean {
    return this.subtotalInr() >= coupon.minOrderInr;
  }

  protected formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount);
  }
}
