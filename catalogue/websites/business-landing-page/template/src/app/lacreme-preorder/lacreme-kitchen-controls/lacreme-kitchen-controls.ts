import { Component, computed, inject, output, signal } from '@angular/core';
import { BakeryMenuItem, LaCremeKitchenStore } from '../lacreme-kitchen.store';

@Component({
  selector: 'app-lacreme-kitchen-controls',
  templateUrl: './lacreme-kitchen-controls.html',
  styleUrl: './lacreme-kitchen-controls.scss'
})
export class LaCremeKitchenControlsComponent {
  protected readonly store = inject(LaCremeKitchenStore);
  readonly closeControls = output<void>();

  protected readonly selectedDate = signal(this.tomorrowIso());
  protected readonly addOpen = signal(false);
  protected readonly draftName = signal('');
  protected readonly draftPrice = signal('850');
  protected readonly draftDesc = signal('');
  protected readonly draftBadge = signal('Christmas Special');
  protected readonly draftStockNote = signal('');
  protected readonly draftImageUrl = signal('');
  protected readonly draftError = signal('');
  protected readonly statusNotice = signal('');

  protected readonly defaultCap = computed(() => this.store.state().defaultDailyCap);
  protected readonly menuItems = computed(() => this.store.state().menuItems);
  protected readonly activeCap = computed(() => this.store.capForDate(this.selectedDate()));
  protected readonly activeBooked = computed(() => this.store.bookedForDate(this.selectedDate()));
  protected readonly activeRemaining = computed(() => this.store.remainingForDate(this.selectedDate()));
  protected readonly hasDateOverride = computed(() =>
    Object.prototype.hasOwnProperty.call(this.store.state().dateCaps, this.selectedDate())
  );

  protected onDateChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
      this.selectedDate.set(val);
      this.statusNotice.set('');
    }
  }

  protected adjustDefaultCap(delta: number): void {
    this.store.setDefaultDailyCap(this.defaultCap() + delta);
    this.notify('Updated default daily pre-order cap.');
  }

  protected onDefaultCapInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val) && val >= 0) {
      this.store.setDefaultDailyCap(val);
    }
  }

  protected adjustDateCap(delta: number): void {
    this.store.setDateCap(this.selectedDate(), this.activeCap() + delta);
    this.notify(`Updated pre-order cap for ${this.selectedDate()}.`);
  }

  protected markDateClosed(): void {
    this.store.setDateCap(this.selectedDate(), this.activeBooked());
    this.notify(`Capped ${this.selectedDate()} at current bookings — no new orders accepted for this date.`);
  }

  protected clearDateOverride(): void {
    this.store.clearDateCap(this.selectedDate());
    this.notify(`Cleared date override for ${this.selectedDate()}.`);
  }

  protected resetDateBookings(): void {
    this.store.resetBookingsForDate(this.selectedDate());
    this.notify(`Reset booked count for ${this.selectedDate()} to 0.`);
  }

  protected toggleVisible(item: BakeryMenuItem): void {
    this.store.toggleItemVisible(item.id);
    this.notify(`${item.name} is now ${item.visible ? 'hidden from' : 'shown on'} the pre-order menu.`);
  }

  protected toggleStock(item: BakeryMenuItem): void {
    this.store.toggleItemStock(item.id);
    this.notify(`${item.name} marked ${item.inStock ? 'Sold Out' : 'Available'}.`);
  }

  protected onPriceChange(item: BakeryMenuItem, event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val) && val > 0) {
      this.store.updateItemPrice(item.id, val);
    }
  }

  protected toggleAddForm(): void {
    this.addOpen.update((open) => !open);
    this.draftError.set('');
  }

  protected onInput(sig: ReturnType<typeof signal<string>>, event: Event): void {
    sig.set((event.target as HTMLInputElement | HTMLTextAreaElement).value);
    this.draftError.set('');
  }

  protected submitNewItem(): void {
    const name = this.draftName().trim();
    const price = Number(this.draftPrice());
    if (name.length < 2) {
      this.draftError.set('Enter an item name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(price) || price < 1) {
      this.draftError.set('Enter a valid price in ₹.');
      return;
    }
    this.store.addMenuItem({
      name,
      description: this.draftDesc(),
      priceInr: price,
      badge: this.draftBadge(),
      stockNote: this.draftStockNote(),
      imageUrl: this.draftImageUrl()
    });
    this.draftName.set('');
    this.draftPrice.set('850');
    this.draftDesc.set('');
    this.draftStockNote.set('');
    this.draftImageUrl.set('');
    this.addOpen.set(false);
    this.notify(`Added "${name}" to the pre-order menu.`);
  }

  protected removeItem(item: BakeryMenuItem): void {
    this.store.removeMenuItem(item.id);
    this.notify(`Removed "${item.name}" from menu.`);
  }

  protected resetAll(): void {
    this.store.resetDefaults();
    this.notify('Restored default La Crème menu and daily slot limits.');
  }

  private notify(msg: string): void {
    this.statusNotice.set(msg);
  }

  private tomorrowIso(): string {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
