import { Injectable, signal } from '@angular/core';

export interface BakeryMenuItem {
  id: string;
  name: string;
  description: string;
  priceInr: number;
  badge: string;
  inStock: boolean;
  visible: boolean;
  maxQty: number;
  stockNote?: string;
  imageUrl?: string;
}

export interface KitchenState {
  defaultDailyCap: number;
  dateCaps: Record<string, number>;
  bookedCounts: Record<string, number>;
  menuItems: BakeryMenuItem[];
}

const KITCHEN_STORAGE_KEY = 'lacreme_kitchen_state_v1';
export const DEFAULT_DAILY_SLOT_CAP = 10;

export const DEFAULT_MENU_ITEMS: readonly BakeryMenuItem[] = [
  {
    id: 'christmas-special-box',
    name: 'Christmas Special Box',
    description:
      'Limited festive gold tin with spiced plum cake squares, chocolate-dipped shortbread & signature brownie bites.',
    priceInr: 1250,
    badge: 'Christmas Special',
    inStock: true,
    visible: true,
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
    visible: true,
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
    visible: true,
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
    visible: true,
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
    visible: true,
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
    visible: true,
    maxQty: 0,
    stockNote: 'Sold out for tomorrow’s bake'
  }
];

function cloneDefaultItems(): BakeryMenuItem[] {
  return DEFAULT_MENU_ITEMS.map((item) => ({ ...item }));
}

function defaultTomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Injectable({ providedIn: 'root' })
export class LaCremeKitchenStore {
  private readonly tomorrowIso = defaultTomorrowIso();
  private readonly stateSignal = signal<KitchenState>(this.loadInitialState());

  readonly state = this.stateSignal.asReadonly();

  capForDate(dateIso: string): number {
    const s = this.stateSignal();
    const override = s.dateCaps[dateIso];
    if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
      return Math.floor(override);
    }
    return s.defaultDailyCap;
  }

  bookedForDate(dateIso: string): number {
    const s = this.stateSignal();
    if (Object.prototype.hasOwnProperty.call(s.bookedCounts, dateIso)) {
      return Math.max(0, Math.floor(s.bookedCounts[dateIso]));
    }
    if (dateIso === this.tomorrowIso) {
      return 4;
    }
    if (dateIso.endsWith('-12-24') || dateIso.endsWith('-12-25')) {
      return 7;
    }
    return 2;
  }

  remainingForDate(dateIso: string): number {
    return Math.max(0, this.capForDate(dateIso) - this.bookedForDate(dateIso));
  }

  visibleMenuItems(): BakeryMenuItem[] {
    return this.stateSignal().menuItems.filter((item) => item.visible);
  }

  recordBooking(dateIso: string): void {
    const currentBooked = this.bookedForDate(dateIso);
    this.updateState((prev) => ({
      ...prev,
      bookedCounts: { ...prev.bookedCounts, [dateIso]: currentBooked + 1 }
    }));
  }

  setDefaultDailyCap(cap: number): void {
    const clamped = Math.max(0, Math.min(200, Math.floor(Number(cap) || 0)));
    this.updateState((prev) => ({ ...prev, defaultDailyCap: clamped }));
  }

  setDateCap(dateIso: string, cap: number): void {
    const clamped = Math.max(0, Math.min(200, Math.floor(Number(cap) || 0)));
    this.updateState((prev) => ({
      ...prev,
      dateCaps: { ...prev.dateCaps, [dateIso]: clamped }
    }));
  }

  clearDateCap(dateIso: string): void {
    this.updateState((prev) => {
      const next = { ...prev.dateCaps };
      delete next[dateIso];
      return { ...prev, dateCaps: next };
    });
  }

  resetBookingsForDate(dateIso: string): void {
    this.updateState((prev) => ({
      ...prev,
      bookedCounts: { ...prev.bookedCounts, [dateIso]: 0 }
    }));
  }

  toggleItemVisible(itemId: string): void {
    this.updateState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) =>
        item.id === itemId ? { ...item, visible: !item.visible } : item
      )
    }));
  }

  toggleItemStock(itemId: string): void {
    this.updateState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) => {
        if (item.id !== itemId) return item;
        const nextStock = !item.inStock;
        return {
          ...item,
          inStock: nextStock,
          maxQty: nextStock ? Math.max(1, item.maxQty || 4) : 0,
          badge: nextStock && item.badge === 'Out of Stock' ? 'Available' : !nextStock ? 'Out of Stock' : item.badge,
          stockNote: nextStock && item.stockNote?.toLowerCase().includes('sold out') ? undefined : item.stockNote
        };
      })
    }));
  }

  updateItemPrice(itemId: string, priceInr: number): void {
    const clean = Math.max(1, Math.min(50000, Math.round(Number(priceInr) || 0)));
    this.updateState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) =>
        item.id === itemId ? { ...item, priceInr: clean } : item
      )
    }));
  }

  addMenuItem(draft: {
    name: string;
    description: string;
    priceInr: number;
    badge: string;
    stockNote?: string;
    imageUrl?: string;
  }): void {
    const slug = draft.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-bake';
    const item: BakeryMenuItem = {
      id: `${slug}-${Date.now().toString(36)}`,
      name: draft.name.trim(),
      description: draft.description.trim() || 'Freshly baked in small batches.',
      priceInr: Math.max(1, Math.round(draft.priceInr)),
      badge: draft.badge.trim() || 'Special',
      inStock: true,
      visible: true,
      maxQty: 4,
      stockNote: draft.stockNote?.trim() || undefined,
      imageUrl: this.safeImageUrl(draft.imageUrl)
    };
    this.updateState((prev) => ({
      ...prev,
      menuItems: [item, ...prev.menuItems]
    }));
  }

  removeMenuItem(itemId: string): void {
    this.updateState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.filter((item) => item.id !== itemId)
    }));
  }

  resetDefaults(): void {
    const fresh: KitchenState = {
      defaultDailyCap: DEFAULT_DAILY_SLOT_CAP,
      dateCaps: {},
      bookedCounts: {},
      menuItems: cloneDefaultItems()
    };
    this.stateSignal.set(fresh);
    this.persistState(fresh);
  }

  private safeImageUrl(value?: string): string | undefined {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;
    if (/^assets\/[a-zA-Z0-9._/-]+$/.test(trimmed) && !trimmed.includes('..')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  }

  private updateState(updater: (prev: KitchenState) => KitchenState): void {
    const next = updater(this.stateSignal());
    this.stateSignal.set(next);
    this.persistState(next);
  }

  private loadInitialState(): KitchenState {
    const fallback: KitchenState = {
      defaultDailyCap: DEFAULT_DAILY_SLOT_CAP,
      dateCaps: {},
      bookedCounts: {},
      menuItems: cloneDefaultItems()
    };
    try {
      if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
        return fallback;
      }
      const raw = window.localStorage.getItem(KITCHEN_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<KitchenState>;
      const items = Array.isArray(parsed.menuItems) && parsed.menuItems.length > 0
        ? parsed.menuItems.map((m) => ({
            id: String(m.id ?? ''),
            name: String(m.name ?? ''),
            description: String(m.description ?? ''),
            priceInr: Number(m.priceInr) > 0 ? Math.round(Number(m.priceInr)) : 500,
            badge: String(m.badge ?? 'Available'),
            inStock: Boolean(m.inStock),
            visible: m.visible !== false,
            maxQty: Number(m.maxQty) >= 0 ? Math.floor(Number(m.maxQty)) : 4,
            stockNote: typeof m.stockNote === 'string' && m.stockNote.trim() ? m.stockNote.trim() : undefined,
            imageUrl: this.safeImageUrl(m.imageUrl)
          })).filter((m) => m.id && m.name)
        : cloneDefaultItems();
      return {
        defaultDailyCap:
          typeof parsed.defaultDailyCap === 'number' && parsed.defaultDailyCap >= 0
            ? Math.floor(parsed.defaultDailyCap)
            : DEFAULT_DAILY_SLOT_CAP,
        dateCaps: parsed.dateCaps && typeof parsed.dateCaps === 'object' ? { ...parsed.dateCaps } : {},
        bookedCounts: parsed.bookedCounts && typeof parsed.bookedCounts === 'object' ? { ...parsed.bookedCounts } : {},
        menuItems: items.length > 0 ? items : cloneDefaultItems()
      };
    } catch {
      return fallback;
    }
  }

  private persistState(next: KitchenState): void {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
        window.localStorage.setItem(KITCHEN_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore storage errors in private browsing or test environments.
    }
  }
}
