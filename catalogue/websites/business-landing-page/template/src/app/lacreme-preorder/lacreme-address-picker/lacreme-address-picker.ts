import { Component, OnInit, input, output, signal } from '@angular/core';

export type AddressLabel = 'Home' | 'Work' | 'Other';

export interface SavedDeliveryAddress {
  id: string;
  label: AddressLabel;
  flatFloorLandmark: string;
  mapsLink: string;
}

const STORAGE_KEY = 'lacreme_saved_addresses_v1';
const MAPS_URL_PATTERN = /^https?:\/\/.+/i;

@Component({
  selector: 'app-lacreme-address-picker',
  templateUrl: './lacreme-address-picker.html',
  styleUrl: './lacreme-address-picker.scss'
})
export class LaCremeAddressPickerComponent implements OnInit {
  readonly currentMapsLink = input('');
  readonly currentFlatFloor = input('');
  readonly addressSelected = output<SavedDeliveryAddress>();

  protected readonly labels: readonly AddressLabel[] = ['Home', 'Work', 'Other'];
  protected readonly savedAddresses = signal<SavedDeliveryAddress[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly panelOpen = signal(false);
  protected readonly addingNew = signal(false);

  protected readonly draftLabel = signal<AddressLabel>('Home');
  protected readonly draftMapsLink = signal('');
  protected readonly draftFlatFloor = signal('');
  protected readonly draftError = signal('');
  protected readonly gpsStatus = signal('');
  protected readonly gpsLoading = signal(false);

  ngOnInit(): void {
    const loaded = this.readFromStorage();
    if (loaded.length > 0) {
      this.savedAddresses.set(loaded);
      this.selectedId.set(loaded[0].id);
      this.addressSelected.emit(loaded[0]);
    }
  }

  protected activeAddress(): SavedDeliveryAddress | null {
    const id = this.selectedId();
    return this.savedAddresses().find((a) => a.id === id) ?? null;
  }

  protected togglePanel(): void {
    const next = !this.panelOpen();
    this.panelOpen.set(next);
    if (next && this.savedAddresses().length === 0) {
      this.openAddForm();
    } else if (!next) {
      this.addingNew.set(false);
      this.draftError.set('');
      this.gpsStatus.set('');
    }
  }

  protected selectSaved(address: SavedDeliveryAddress): void {
    this.selectedId.set(address.id);
    this.addingNew.set(false);
    this.draftError.set('');
    this.addressSelected.emit(address);
  }

  protected confirmSelection(): void {
    const chosen = this.activeAddress();
    if (chosen) {
      this.addressSelected.emit(chosen);
      this.panelOpen.set(false);
    }
  }

  protected openAddForm(): void {
    this.addingNew.set(true);
    this.draftLabel.set(this.savedAddresses().some((a) => a.label === 'Home') ? 'Work' : 'Home');
    this.draftMapsLink.set(this.currentMapsLink().trim());
    this.draftFlatFloor.set(this.currentFlatFloor().trim());
    this.draftError.set('');
    this.gpsStatus.set('');
  }

  protected cancelAddForm(): void {
    this.addingNew.set(false);
    this.draftError.set('');
    this.gpsStatus.set('');
    if (this.savedAddresses().length === 0) {
      this.panelOpen.set(false);
    }
  }

  protected setDraftLabel(label: AddressLabel): void {
    this.draftLabel.set(label);
  }

  protected onDraftMapsInput(event: Event): void {
    this.draftMapsLink.set((event.target as HTMLInputElement).value);
    this.draftError.set('');
  }

  protected onDraftFlatInput(event: Event): void {
    this.draftFlatFloor.set((event.target as HTMLInputElement).value);
    this.draftError.set('');
  }

  protected useCurrentLocation(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.gpsStatus.set('GPS location is unavailable on this browser. Paste a Google Maps link instead.');
      return;
    }
    this.gpsLoading.set(true);
    this.gpsStatus.set('Fetching your current GPS pin…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.gpsLoading.set(false);
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        this.draftMapsLink.set(`https://maps.google.com/?q=${lat},${lng}`);
        this.draftError.set('');
        this.gpsStatus.set('GPS pin added! Add your flat/floor and confirm location.');
      },
      () => {
        this.gpsLoading.set(false);
        this.gpsStatus.set('Could not access GPS permission. Paste a Google Maps link below.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  protected saveNewAddress(): void {
    const maps = this.draftMapsLink().trim();
    const flat = this.draftFlatFloor().trim();
    if (!maps || !MAPS_URL_PATTERN.test(maps)) {
      this.draftError.set('Paste a valid Google Maps link (https://...) or use GPS.');
      return;
    }
    if (flat.length < 4) {
      this.draftError.set('Enter your flat, floor, and nearest landmark.');
      return;
    }
    const created: SavedDeliveryAddress = {
      id: `addr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      label: this.draftLabel(),
      flatFloorLandmark: flat,
      mapsLink: maps
    };
    const next = [created, ...this.savedAddresses().slice(0, 4)];
    this.savedAddresses.set(next);
    this.selectedId.set(created.id);
    this.persistToStorage(next);
    this.addingNew.set(false);
    this.panelOpen.set(false);
    this.draftError.set('');
    this.addressSelected.emit(created);
  }

  protected removeAddress(id: string, event: Event): void {
    event.stopPropagation();
    const remaining = this.savedAddresses().filter((a) => a.id !== id);
    this.savedAddresses.set(remaining);
    this.persistToStorage(remaining);
    if (this.selectedId() === id) {
      const fallback = remaining[0] ?? null;
      this.selectedId.set(fallback?.id ?? null);
      if (fallback) {
        this.addressSelected.emit(fallback);
      }
    }
  }

  private readFromStorage(): SavedDeliveryAddress[] {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is SavedDeliveryAddress =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          (item.label === 'Home' || item.label === 'Work' || item.label === 'Other') &&
          typeof item.flatFloorLandmark === 'string' &&
          typeof item.mapsLink === 'string' &&
          MAPS_URL_PATTERN.test(item.mapsLink)
      );
    } catch {
      return [];
    }
  }

  private persistToStorage(list: SavedDeliveryAddress[]): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota or private-mode errors.
    }
  }
}
