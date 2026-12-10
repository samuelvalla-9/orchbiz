import { Component, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-lacreme-bill-bar',
  templateUrl: './lacreme-bill-bar.html',
  styleUrl: './lacreme-bill-bar.scss'
})
export class LaCremeBillBarComponent {
  readonly totalInr = input.required<number>();
  readonly gatewayFeeSaved = input(0);
  readonly isSubmitting = input(false);
  readonly slotsFull = input(false);
  readonly showStickyBar = input(true);
  readonly showBillCard = input(true);
  readonly ctaLabel = input('RESERVE SLOT ▸');
  readonly reserveClicked = output<void>();

  protected readonly expanded = signal(false);

  protected toggle(): void {
    this.expanded.update((open) => !open);
  }

  protected formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount);
  }
}
