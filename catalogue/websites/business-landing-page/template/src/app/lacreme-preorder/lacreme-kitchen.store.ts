import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';

export interface BakeryMenuItem {
  id: string;
  name: string;
  description: string;
  priceInr: number;
  badge: string;
  inStock: boolean;
  visible: boolean;
  dailyCap: number;
  maxQty: number;
  stockNote?: string;
  imageUrl?: string;
}

export interface KitchenState {
  dateItemCaps: Record<string, Record<string, number>>;
  bookedByDateItem: Record<string, Record<string, number>>;
  menuItems: BakeryMenuItem[];
}

export interface KitchenApiResponse extends KitchenState {
  configured: boolean;
  updatedAt?: string | null;
}

export const LACREME_KITCHEN_API_PATH = '/api/tenants/lacreme/kitchen';
export const LACREME_KITCHEN_VERIFY_PATH = '/api/tenants/lacreme/kitchen/verify';
export const KITCHEN_PASSCODE_HEADER = 'X-Kitchen-Passcode';

const SESSION_PASSCODE_KEY = 'lacreme_kitchen_passcode_v1';

export const DEFAULT_MENU_ITEMS: readonly BakeryMenuItem[] = [
  {
    id: 'signature-tasting-box',
    name: 'Signature Tasting Box',
    description:
      'Limited small-batch gold tin with Belgian brownie bites, chocolate-dipped shortbread & signature cookies.',
    priceInr: 1250,
    badge: 'Signature Box',
    inStock: true,
    visible: true,
    dailyCap: 6,
    maxQty: 4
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
    dailyCap: 8,
    maxQty: 5
  },
  {
    id: 'classic-nutella-scoopie',
    name: 'Classic Nutella Scoopie',
    description:
      'Warm chocolate-chip cookie tub generously stuffed with molten Nutella, crafted for effortless scooping.',
    priceInr: 850,
    badge: 'Popular',
    inStock: true,
    visible: true,
    dailyCap: 6,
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
    dailyCap: 6,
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
    dailyCap: 5,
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
    dailyCap: 0,
    maxQty: 0,
    stockNote: 'Sold out for tomorrow’s bake'
  }
];

function cloneDefaultItems(): BakeryMenuItem[] {
  return DEFAULT_MENU_ITEMS.map((item) => ({ ...item }));
}

function clampCap(value: number): number {
  return Math.max(0, Math.min(200, Math.floor(Number(value) || 0)));
}

function clearSoldOutNote(stockNote?: string): string | undefined {
  return stockNote?.toLowerCase().includes('sold out') ? undefined : stockNote;
}

function activateItemStock(item: BakeryMenuItem, dailyCap: number): BakeryMenuItem {
  return {
    ...item,
    inStock: true,
    dailyCap,
    maxQty: Math.max(1, item.maxQty || 4),
    badge: item.badge === 'Out of Stock' ? 'Available' : item.badge,
    stockNote: clearSoldOutNote(item.stockNote)
  };
}

@Injectable({ providedIn: 'root' })
export class LaCremeKitchenStore {
  private readonly http = inject(HttpClient);
  private readonly stateSignal = signal<KitchenState>({
    dateItemCaps: {},
    bookedByDateItem: {},
    menuItems: cloneDefaultItems()
  });

  readonly state = this.stateSignal.asReadonly();
  readonly configured = signal(false);
  readonly authenticated = signal(false);
  readonly syncStatus = signal<'idle' | 'loading' | 'saving' | 'saved' | 'error'>('idle');
  readonly syncError = signal('');

  private ownerPasscode = '';

  loadFromServer(): void {
    this.syncStatus.set('loading');
    this.syncError.set('');
    this.http.get<KitchenApiResponse>(LACREME_KITCHEN_API_PATH).pipe(
      catchError(() => of(null))
    ).subscribe((res) => {
      if (!res) {
        this.syncStatus.set('idle');
        return;
      }
      if (res.configured && Array.isArray(res.menuItems) && res.menuItems.length > 0) {
        this.stateSignal.set(this.sanitizeState(res));
        this.configured.set(true);
      } else {
        this.configured.set(false);
      }
      this.syncStatus.set('idle');
    });
  }

  restoreSessionIfPresent(): void {
    if (this.authenticated()) {
      return;
    }
    const saved = this.readSessionPasscode();
    if (!saved) {
      return;
    }
    this.verifyPasscode(saved).subscribe({
      error: () => {
        this.clearSessionPasscode();
      }
    });
  }

  verifyPasscode(candidate: string): Observable<{ authenticated: boolean }> {
    const trimmed = candidate.trim();
    const headers = new HttpHeaders({ [KITCHEN_PASSCODE_HEADER]: trimmed });
    return this.http.post<{ authenticated: boolean }>(LACREME_KITCHEN_VERIFY_PATH, {}, { headers }).pipe(
      tap(() => {
        this.ownerPasscode = trimmed;
        this.authenticated.set(true);
        this.syncError.set('');
        this.writeSessionPasscode(trimmed);
      })
    );
  }

  lock(): void {
    this.ownerPasscode = '';
    this.authenticated.set(false);
    this.syncStatus.set('idle');
    this.syncError.set('');
    this.clearSessionPasscode();
  }

  publishCurrentState(): void {
    if (!this.authenticated() || !this.ownerPasscode) {
      return;
    }
    this.saveToServer(this.stateSignal());
  }

  visibleMenuItems(): BakeryMenuItem[] {
    return this.stateSignal().menuItems.filter((item) => item.visible);
  }

  hasItemDateOverride(dateIso: string, itemId: string): boolean {
    const dayMap = this.stateSignal().dateItemCaps[dateIso];
    return Boolean(dayMap && Object.prototype.hasOwnProperty.call(dayMap, itemId));
  }

  itemCapForDate(dateIso: string, itemId: string): number {
    const s = this.stateSignal();
    const item = s.menuItems.find((m) => m.id === itemId);
    if (!item || !item.inStock) {
      return 0;
    }
    const dayMap = s.dateItemCaps[dateIso];
    if (dayMap && Object.prototype.hasOwnProperty.call(dayMap, itemId)) {
      const override = dayMap[itemId];
      if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
        return Math.floor(override);
      }
    }
    return Math.max(0, Math.floor(item.dailyCap));
  }

  itemBookedForDate(dateIso: string, itemId: string): number {
    const s = this.stateSignal();
    const dayMap = s.bookedByDateItem[dateIso];
    if (dayMap && Object.prototype.hasOwnProperty.call(dayMap, itemId)) {
      return Math.max(0, Math.floor(dayMap[itemId]));
    }
    return 0;
  }

  itemRemainingForDate(dateIso: string, itemId: string): number {
    const cap = this.itemCapForDate(dateIso, itemId);
    if (cap <= 0) {
      return 0;
    }
    return Math.max(0, cap - this.itemBookedForDate(dateIso, itemId));
  }

  totalCapForDate(dateIso: string): number {
    return this.visibleMenuItems().reduce(
      (sum, item) => sum + this.itemCapForDate(dateIso, item.id),
      0
    );
  }

  totalBookedForDate(dateIso: string): number {
    return this.visibleMenuItems().reduce(
      (sum, item) => sum + Math.min(this.itemCapForDate(dateIso, item.id), this.itemBookedForDate(dateIso, item.id)),
      0
    );
  }

  totalRemainingForDate(dateIso: string): number {
    return this.visibleMenuItems().reduce(
      (sum, item) => sum + this.itemRemainingForDate(dateIso, item.id),
      0
    );
  }

  availableItemsCountForDate(dateIso: string): number {
    return this.visibleMenuItems().filter(
      (item) => this.itemRemainingForDate(dateIso, item.id) > 0
    ).length;
  }

  recordOrderBookings(dateIso: string, lines: ReadonlyArray<{ id: string; qty: number }>): void {
    if (!dateIso || lines.length === 0) {
      return;
    }
    const prev = this.stateSignal();
    const nextDay: Record<string, number> = { ...(prev.bookedByDateItem[dateIso] ?? {}) };
    for (const line of lines) {
      const current = this.itemBookedForDate(dateIso, line.id);
      nextDay[line.id] = current + Math.max(0, Math.floor(line.qty));
    }
    this.stateSignal.set({
      ...prev,
      bookedByDateItem: {
        ...prev.bookedByDateItem,
        [dateIso]: nextDay
      }
    });
  }

  setItemDefaultCap(itemId: string, cap: number): void {
    const clean = clampCap(cap);
    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) => {
        if (item.id !== itemId) return item;
        return clean > 0 ? activateItemStock(item, clean) : { ...item, dailyCap: 0 };
      })
    }));
  }

  setItemDateCap(dateIso: string, itemId: string, cap: number): void {
    const clean = clampCap(cap);
    this.updateOwnerState((prev) => ({
      ...prev,
      dateItemCaps: {
        ...prev.dateItemCaps,
        [dateIso]: {
          ...(prev.dateItemCaps[dateIso] ?? {}),
          [itemId]: clean
        }
      }
    }));
  }

  clearItemDateCap(dateIso: string, itemId: string): void {
    this.updateOwnerState((prev) => {
      const existing = prev.dateItemCaps[dateIso];
      if (!existing) return prev;
      const nextDay = { ...existing };
      delete nextDay[itemId];
      const nextCaps = { ...prev.dateItemCaps };
      if (Object.keys(nextDay).length === 0) {
        delete nextCaps[dateIso];
      } else {
        nextCaps[dateIso] = nextDay;
      }
      return { ...prev, dateItemCaps: nextCaps };
    });
  }

  markItemDateFull(dateIso: string, itemId: string): void {
    const booked = this.itemBookedForDate(dateIso, itemId);
    this.setItemDateCap(dateIso, itemId, booked);
  }

  markDateClosed(dateIso: string): void {
    const items = this.stateSignal().menuItems;
    this.updateOwnerState((prev) => {
      const nextDay: Record<string, number> = { ...(prev.dateItemCaps[dateIso] ?? {}) };
      for (const item of items) {
        nextDay[item.id] = this.itemBookedForDate(dateIso, item.id);
      }
      return {
        ...prev,
        dateItemCaps: {
          ...prev.dateItemCaps,
          [dateIso]: nextDay
        }
      };
    });
  }

  resetDateBookings(dateIso: string): void {
    const items = this.stateSignal().menuItems;
    this.updateOwnerState((prev) => {
      const nextDay: Record<string, number> = {};
      for (const item of items) {
        nextDay[item.id] = 0;
      }
      return {
        ...prev,
        bookedByDateItem: {
          ...prev.bookedByDateItem,
          [dateIso]: nextDay
        }
      };
    });
  }

  clearDateOverrides(dateIso: string): void {
    this.updateOwnerState((prev) => {
      const nextCaps = { ...prev.dateItemCaps };
      delete nextCaps[dateIso];
      return { ...prev, dateItemCaps: nextCaps };
    });
  }

  toggleItemVisible(itemId: string): void {
    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) =>
        item.id === itemId ? { ...item, visible: !item.visible } : item
      )
    }));
  }

  toggleItemStock(itemId: string): void {
    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) => {
        if (item.id !== itemId) return item;
        if (!item.inStock) {
          return activateItemStock(item, Math.max(1, item.dailyCap || 6));
        }
        return {
          ...item,
          inStock: false,
          maxQty: 0,
          badge: 'Out of Stock'
        };
      })
    }));
  }

  updateItemPrice(itemId: string, priceInr: number): void {
    const clean = Math.max(1, Math.min(50000, Math.round(Number(priceInr) || 0)));
    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) =>
        item.id === itemId ? { ...item, priceInr: clean } : item
      )
    }));
  }

  updateMenuItem(
    itemId: string,
    draft: {
      name: string;
      description: string;
      priceInr: number;
      dailyCap: number;
      maxQty: number;
      badge: string;
      stockNote?: string;
      imageUrl?: string;
    }
  ): void {
    const cleanPrice = Math.max(1, Math.min(50000, Math.round(Number(draft.priceInr) || 0)));
    const cleanCap = clampCap(draft.dailyCap);
    const cleanMaxQty = Math.max(0, Math.min(50, Math.floor(Number(draft.maxQty) || 0)));
    const cleanName = draft.name.trim();
    const cleanDesc = draft.description.trim() || 'Freshly baked in small batches.';
    const cleanBadge = draft.badge.trim() || 'Available';
    const cleanNote = draft.stockNote?.trim() || undefined;
    const cleanImage = this.safeImageUrl(draft.imageUrl);

    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((item) => {
        if (item.id !== itemId) return item;
        const base: BakeryMenuItem = {
          ...item,
          name: cleanName || item.name,
          description: cleanDesc,
          priceInr: cleanPrice,
          badge: cleanBadge,
          dailyCap: cleanCap,
          maxQty: cleanMaxQty,
          stockNote: cleanNote,
          imageUrl: cleanImage
        };
        if (cleanCap > 0 && !item.inStock) {
          return activateItemStock(base, cleanCap);
        }
        return base;
      })
    }));
  }

  isSafeOptionalImageUrl(value?: string): boolean {
    const trimmed = value?.trim();
    if (!trimmed) return true;
    return this.safeImageUrl(trimmed) !== undefined;
  }

  addMenuItem(draft: {
    name: string;
    description: string;
    priceInr: number;
    dailyCap: number;
    badge: string;
    stockNote?: string;
    imageUrl?: string;
  }): void {
    const slug =
      draft.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom-bake';
    const cleanCap = Math.max(1, clampCap(draft.dailyCap || 6));
    const item: BakeryMenuItem = {
      id: `${slug}-${Date.now().toString(36)}`,
      name: draft.name.trim(),
      description: draft.description.trim() || 'Freshly baked in small batches.',
      priceInr: Math.max(1, Math.round(draft.priceInr)),
      badge: draft.badge.trim() || 'Special',
      inStock: true,
      visible: true,
      dailyCap: cleanCap,
      maxQty: Math.min(5, cleanCap),
      stockNote: draft.stockNote?.trim() || undefined,
      imageUrl: this.safeImageUrl(draft.imageUrl)
    };
    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: [item, ...prev.menuItems]
    }));
  }

  removeMenuItem(itemId: string): void {
    this.updateOwnerState((prev) => ({
      ...prev,
      menuItems: prev.menuItems.filter((item) => item.id !== itemId)
    }));
  }

  resetDefaults(): void {
    const fresh: KitchenState = {
      dateItemCaps: {},
      bookedByDateItem: {},
      menuItems: cloneDefaultItems()
    };
    this.stateSignal.set(fresh);
    if (this.authenticated() && this.ownerPasscode) {
      this.saveToServer(fresh);
    }
  }

  private updateOwnerState(updater: (prev: KitchenState) => KitchenState): void {
    const next = updater(this.stateSignal());
    this.stateSignal.set(next);
    if (this.authenticated() && this.ownerPasscode) {
      this.saveToServer(next);
    }
  }

  private saveToServer(next: KitchenState): void {
    this.syncStatus.set('saving');
    this.syncError.set('');
    const headers = new HttpHeaders({ [KITCHEN_PASSCODE_HEADER]: this.ownerPasscode });
    this.http.put<KitchenApiResponse>(LACREME_KITCHEN_API_PATH, next, { headers }).subscribe({
      next: (saved) => {
        if (saved && Array.isArray(saved.menuItems) && saved.menuItems.length > 0) {
          this.stateSignal.set(this.sanitizeState(saved));
        }
        this.configured.set(true);
        this.syncStatus.set('saved');
      },
      error: (err: { status?: number }) => {
        if (err?.status === 401) {
          this.lock();
          this.syncError.set('Owner passcode is invalid or expired. Please unlock again.');
          return;
        }
        this.syncStatus.set('error');
        this.syncError.set(
          err?.status === 429
            ? 'Too many updates in a short time. Please wait a moment and try again.'
            : 'Could not save kitchen changes to the server. Please check your connection and try again.'
        );
      }
    });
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

  private sanitizeNestedRecord(raw: unknown): Record<string, Record<string, number>> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const result: Record<string, Record<string, number>> = {};
    for (const [dateKey, dayVal] of Object.entries(raw as Record<string, unknown>)) {
      if (!dayVal || typeof dayVal !== 'object' || Array.isArray(dayVal)) {
        continue;
      }
      const cleanDay: Record<string, number> = {};
      for (const [itemKey, count] of Object.entries(dayVal as Record<string, unknown>)) {
        if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
          cleanDay[itemKey] = Math.floor(count);
        }
      }
      result[dateKey] = cleanDay;
    }
    return result;
  }

  private sanitizeState(parsed: Partial<KitchenState>): KitchenState {
    const items =
      Array.isArray(parsed.menuItems) && parsed.menuItems.length > 0
        ? parsed.menuItems
            .map((m) => {
              const inStock = Boolean(m.inStock);
              const rawBadge = String(m.badge ?? 'Available');
              const rawNote =
                typeof m.stockNote === 'string' && m.stockNote.trim()
                  ? m.stockNote.trim()
                  : undefined;
              return {
                id: String(m.id ?? ''),
                name: String(m.name ?? ''),
                description: String(m.description ?? ''),
                priceInr: Number(m.priceInr) > 0 ? Math.round(Number(m.priceInr)) : 500,
                badge: inStock && rawBadge === 'Out of Stock' ? 'Available' : rawBadge,
                inStock,
                visible: m.visible !== false,
                dailyCap:
                  typeof m.dailyCap === 'number' && m.dailyCap >= 0
                    ? Math.floor(m.dailyCap)
                    : inStock
                      ? 6
                      : 0,
                maxQty: Number(m.maxQty) >= 0 ? Math.floor(Number(m.maxQty)) : 4,
                stockNote: inStock ? clearSoldOutNote(rawNote) : rawNote,
                imageUrl: this.safeImageUrl(m.imageUrl)
              };
            })
            .filter((m) => m.id && m.name)
        : cloneDefaultItems();
    return {
      dateItemCaps: this.sanitizeNestedRecord(parsed.dateItemCaps),
      bookedByDateItem: this.sanitizeNestedRecord(parsed.bookedByDateItem),
      menuItems: items.length > 0 ? items : cloneDefaultItems()
    };
  }

  private readSessionPasscode(): string {
    try {
      if (typeof window !== 'undefined' && typeof window.sessionStorage?.getItem === 'function') {
        return window.sessionStorage.getItem(SESSION_PASSCODE_KEY) ?? '';
      }
    } catch {
      // Ignore storage restrictions.
    }
    return '';
  }

  private writeSessionPasscode(value: string): void {
    try {
      if (typeof window !== 'undefined' && typeof window.sessionStorage?.setItem === 'function') {
        window.sessionStorage.setItem(SESSION_PASSCODE_KEY, value);
      }
    } catch {
      // Ignore storage restrictions.
    }
  }

  private clearSessionPasscode(): void {
    try {
      if (typeof window !== 'undefined' && typeof window.sessionStorage?.removeItem === 'function') {
        window.sessionStorage.removeItem(SESSION_PASSCODE_KEY);
      }
    } catch {
      // Ignore storage restrictions.
    }
  }
}
