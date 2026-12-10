import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { BakeryMenuItem, LaCremeKitchenStore } from '../lacreme-kitchen.store';

@Component({
  selector: 'app-lacreme-kitchen-controls',
  templateUrl: './lacreme-kitchen-controls.html',
  styleUrl: './lacreme-kitchen-controls.scss'
})
export class LaCremeKitchenControlsComponent implements OnInit {
  protected readonly store = inject(LaCremeKitchenStore);
  readonly closeControls = output<void>();

  protected readonly passcodeInput = signal('');
  protected readonly showPasscode = signal(false);
  protected readonly authError = signal('');
  protected readonly isVerifying = signal(false);

  protected readonly selectedDate = signal(this.tomorrowIso());
  protected readonly addOpen = signal(false);
  protected readonly draftName = signal('');
  protected readonly draftPrice = signal('850');
  protected readonly draftDailyCap = signal('6');
  protected readonly draftDesc = signal('');
  protected readonly draftBadge = signal('Limited Batch');
  protected readonly draftStockNote = signal('');
  protected readonly draftImageUrl = signal('');
  protected readonly draftError = signal('');
  protected readonly editingItemId = signal<string | null>(null);
  protected readonly editName = signal('');
  protected readonly editPrice = signal('');
  protected readonly editDailyCap = signal('');
  protected readonly editMaxQty = signal('');
  protected readonly editBadge = signal('');
  protected readonly editDesc = signal('');
  protected readonly editStockNote = signal('');
  protected readonly editImageUrl = signal('');
  protected readonly editError = signal('');
  protected readonly statusNotice = signal('');

  protected readonly menuItems = computed(() => this.store.state().menuItems);
  protected readonly totalCap = computed(() => this.store.totalCapForDate(this.selectedDate()));
  protected readonly totalBooked = computed(() => this.store.totalBookedForDate(this.selectedDate()));
  protected readonly totalRemaining = computed(() => this.store.totalRemainingForDate(this.selectedDate()));
  protected readonly availableItemsCount = computed(() =>
    this.store.availableItemsCountForDate(this.selectedDate())
  );
  protected readonly hasAnyDateOverride = computed(() => {
    const dayMap = this.store.state().dateItemCaps[this.selectedDate()];
    return Boolean(dayMap && Object.keys(dayMap).length > 0);
  });

  ngOnInit(): void {
    this.store.restoreSessionIfPresent();
  }

  protected onPasscodeInput(event: Event): void {
    this.passcodeInput.set((event.target as HTMLInputElement).value);
    this.authError.set('');
  }

  protected toggleShowPasscode(): void {
    this.showPasscode.update((v) => !v);
  }

  protected unlockControls(event: Event): void {
    event.preventDefault();
    if (this.isVerifying()) {
      return;
    }
    const candidate = this.passcodeInput().trim();
    if (!candidate) {
      this.authError.set('Enter the owner passcode to continue.');
      return;
    }
    this.isVerifying.set(true);
    this.authError.set('');
    this.store.verifyPasscode(candidate).subscribe({
      next: () => {
        this.isVerifying.set(false);
        this.passcodeInput.set('');
        this.statusNotice.set('Owner Kitchen Controls unlocked. Changes save live for all customers.');
      },
      error: (err: HttpErrorResponse) => {
        this.isVerifying.set(false);
        if (err.status === 401) {
          this.authError.set('Incorrect owner passcode. Please try again.');
        } else if (err.status === 429) {
          this.authError.set('Too many passcode attempts. Please wait a minute and try again.');
        } else if (err.status === 503) {
          this.authError.set('Owner Kitchen Controls are not enabled on this server yet.');
        } else if (err.status === 0) {
          this.authError.set('Could not reach the kitchen server. Make sure the OrchBiz Lead API is running.');
        } else {
          this.authError.set('Could not verify passcode right now. Please try again.');
        }
      }
    });
  }

  protected lockControls(): void {
    this.store.lock();
    this.passcodeInput.set('');
    this.authError.set('');
    this.statusNotice.set('');
  }

  protected publishMenuNow(): void {
    this.store.publishCurrentState();
    this.notify('Published live pre-order menu and daily caps for all customers.');
  }

  protected onDateChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
      this.selectedDate.set(val);
      this.statusNotice.set('');
    }
  }

  protected capFor(item: BakeryMenuItem): number {
    return this.store.itemCapForDate(this.selectedDate(), item.id);
  }

  protected bookedFor(item: BakeryMenuItem): number {
    return this.store.itemBookedForDate(this.selectedDate(), item.id);
  }

  protected remainingFor(item: BakeryMenuItem): number {
    return this.store.itemRemainingForDate(this.selectedDate(), item.id);
  }

  protected hasOverrideFor(item: BakeryMenuItem): boolean {
    return this.store.hasItemDateOverride(this.selectedDate(), item.id);
  }

  protected adjustItemDefaultCap(item: BakeryMenuItem, delta: number): void {
    this.store.setItemDefaultCap(item.id, item.dailyCap + delta);
    this.notify(`Updated default daily cap for ${item.name}.`);
  }

  protected onItemDefaultCapInput(item: BakeryMenuItem, event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val) && val >= 0) {
      this.store.setItemDefaultCap(item.id, val);
    }
  }

  protected adjustItemDateCap(item: BakeryMenuItem, delta: number): void {
    this.store.setItemDateCap(this.selectedDate(), item.id, this.capFor(item) + delta);
    this.notify(`Updated ${item.name} cap for ${this.selectedDate()}.`);
  }

  protected clearItemOverride(item: BakeryMenuItem): void {
    this.store.clearItemDateCap(this.selectedDate(), item.id);
    this.notify(`Restored default cap for ${item.name} on ${this.selectedDate()}.`);
  }

  protected markWholeDateClosed(): void {
    this.store.markDateClosed(this.selectedDate());
    this.notify(`Closed all items for ${this.selectedDate()} - no new pre-orders accepted for this date.`);
  }

  protected resetDateBookings(): void {
    this.store.resetDateBookings(this.selectedDate());
    this.notify(`Reset all item bookings for ${this.selectedDate()} to 0.`);
  }

  protected clearAllDateOverrides(): void {
    this.store.clearDateOverrides(this.selectedDate());
    this.notify(`Cleared all per-item date overrides for ${this.selectedDate()}.`);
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

  protected startEdit(item: BakeryMenuItem): void {
    this.editingItemId.set(item.id);
    this.editName.set(item.name);
    this.editPrice.set(String(item.priceInr));
    this.editDailyCap.set(String(item.dailyCap));
    this.editMaxQty.set(String(item.maxQty));
    this.editBadge.set(item.badge);
    this.editDesc.set(item.description);
    this.editStockNote.set(item.stockNote ?? '');
    this.editImageUrl.set(item.imageUrl ?? '');
    this.editError.set('');
  }

  protected cancelEdit(): void {
    this.editingItemId.set(null);
    this.editError.set('');
  }

  protected onEditInput(sig: ReturnType<typeof signal<string>>, event: Event): void {
    sig.set((event.target as HTMLInputElement | HTMLTextAreaElement).value);
    this.editError.set('');
  }

  protected saveItemEdit(item: BakeryMenuItem): void {
    const name = this.editName().trim();
    const price = Number(this.editPrice());
    const dailyCap = Number(this.editDailyCap());
    const maxQty = Number(this.editMaxQty());
    const imageUrl = this.editImageUrl().trim();
    if (name.length < 2) {
      this.editError.set('Enter an item name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(price) || price < 1 || price > 50000) {
      this.editError.set('Enter a valid price in ₹ (1 to 50,000).');
      return;
    }
    if (!Number.isFinite(dailyCap) || dailyCap < 0 || dailyCap > 200) {
      this.editError.set('Enter a valid daily batch cap (0 to 200).');
      return;
    }
    if (!Number.isFinite(maxQty) || maxQty < 0 || maxQty > 50) {
      this.editError.set('Enter a valid max per order (0 to 50).');
      return;
    }
    if (!this.store.isSafeOptionalImageUrl(imageUrl)) {
      this.editError.set('Photo URL must start with https:// or assets/...');
      return;
    }
    this.store.updateMenuItem(item.id, {
      name,
      description: this.editDesc(),
      priceInr: price,
      dailyCap,
      maxQty,
      badge: this.editBadge(),
      stockNote: this.editStockNote(),
      imageUrl
    });
    this.editingItemId.set(null);
    this.editError.set('');
    this.notify(`Saved changes for "${name}".`);
  }

  protected submitNewItem(): void {
    const name = this.draftName().trim();
    const price = Number(this.draftPrice());
    const dailyCap = Number(this.draftDailyCap());
    const imageUrl = this.draftImageUrl().trim();
    if (name.length < 2) {
      this.draftError.set('Enter an item name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(price) || price < 1) {
      this.draftError.set('Enter a valid price in ₹.');
      return;
    }
    if (!Number.isFinite(dailyCap) || dailyCap < 1) {
      this.draftError.set('Enter a daily batch cap of at least 1.');
      return;
    }
    if (!this.store.isSafeOptionalImageUrl(imageUrl)) {
      this.draftError.set('Photo URL must start with https:// or assets/...');
      return;
    }
    this.store.addMenuItem({
      name,
      description: this.draftDesc(),
      priceInr: price,
      dailyCap,
      badge: this.draftBadge(),
      stockNote: this.draftStockNote(),
      imageUrl
    });
    this.draftName.set('');
    this.draftPrice.set('850');
    this.draftDailyCap.set('6');
    this.draftDesc.set('');
    this.draftStockNote.set('');
    this.draftImageUrl.set('');
    this.addOpen.set(false);
    this.notify(`Added "${name}" (daily cap: ${Math.floor(dailyCap)}) to the pre-order menu.`);
  }

  protected removeItem(item: BakeryMenuItem): void {
    if (this.editingItemId() === item.id) {
      this.editingItemId.set(null);
    }
    this.store.removeMenuItem(item.id);
    this.notify(`Removed "${item.name}" from menu.`);
  }

  protected resetAll(): void {
    this.store.resetDefaults();
    this.notify('Restored default La Crème menu and per-item daily limits.');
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
