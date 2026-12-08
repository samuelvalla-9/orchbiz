import { Component, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-lacreme-bill-bar',
  templateUrl: './lacreme-bill-bar.html',
  styleUrl: './lacreme-bill-bar.scss'
})
export class LaCremeBillBarComponent {
  readonly subtotalInr = input.required<number>();
  readonly discountInr = input(0);
  readonly couponCode = input('');
  readonly totalInr = input.required<number>();
  readonly gatewayFeeSaved = input(0);
  readonly isSubmitting = input(false);
  readonly showStickyBar = input(true);
  readonly reserveClicked = output<void>();

  protected readonly expanded = signal(false);

  protected toggle(): void {
    this.expanded.update((open) => !open);
  }

  protected formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount);
  }
}
