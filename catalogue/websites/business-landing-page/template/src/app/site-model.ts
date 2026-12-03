export type LayoutPreset = 'editorial' | 'modern-clean' | 'bold-local';

export const LAYOUT_PRESETS: readonly LayoutPreset[] = [
  'editorial',
  'modern-clean',
  'bold-local'
];

export type EnquiryDeliveryMode = 'lead-api' | 'static-webhook' | 'mailto-fallback';

export const ENQUIRY_DELIVERY_MODES: readonly EnquiryDeliveryMode[] = [
  'lead-api',
  'static-webhook',
  'mailto-fallback'
];

export interface ContactActions {
  phone?: string;
  whatsappNumber?: string;
  whatsappPrefill?: string;
  mapsUrl?: string;
  showStickyMobileBar?: boolean;
}

export interface ShowcaseDemo {
  slug: string;
  label: string;
  niche: string;
  preset: LayoutPreset;
  configPath: string;
  copyPath: string;
}

export interface ShowcaseManifest {
  demos: ShowcaseDemo[];
}

export interface SiteField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'select' | 'textarea' | 'date' | 'checkbox';
  required: boolean;
  options?: string[];
  validation?: {
    minLength?: number;
    maxLength?: number;
    pattern?: string;
  };
}

export interface SiteConfig {
  clientSlug: string;
  enabledModules: Array<{ id: string; version: string }>;
  theme: {
    primaryColor: string;
    secondaryColor: string;
    neutralColor?: string;
    backgroundColor?: string;
    headingFont?: string;
    bodyFont?: string;
    layoutPreset?: LayoutPreset;
  };
  assets?: {
    logoUrl?: string;
    heroImageUrl?: string;
    usesPlaceholders?: boolean;
  };
  contentSource: string;
  enquiryForm: {
    deliveryMode?: EnquiryDeliveryMode;
    fields: SiteField[];
    submitEndpoint: string;
    consentText?: string;
  };
  booking: {
    type:
      | 'Google Calendar'
      | 'Calendly Link'
      | 'Built-in Slot Request'
      | 'Manual Follow-up Only';
    url?: string;
  };
  api: {
    baseUrl: string;
    tenantId: string;
  };
  contactActions?: ContactActions;
}

export interface WebsiteCopy {
  clientSlug: string;
  hero: {
    headline: string;
    subheadline: string;
    primaryCta: string;
    secondaryCta?: string;
  };
  services: Array<{
    name: string;
    description: string;
    duration?: string;
    price?: string;
    audience?: string;
  }>;
  differentiators: Array<{ title: string; description: string }>;
  testimonials: Array<{ quote: string; attribution: string }>;
  faq: Array<{ question: string; answer: string }>;
  about?: { heading?: string; body?: string };
  enquiryCta: {
    headline: string;
    body?: string;
    buttonLabel: string;
    successMessage?: string;
  };
  footer: {
    businessName: string;
    location?: string;
    hours?: string;
    contactEmail?: string;
    contactPhone?: string;
    legalNote?: string;
  };
  seo?: { title?: string; description?: string };
}

export function isLayoutPreset(value: unknown): value is LayoutPreset {
  return typeof value === 'string' && (LAYOUT_PRESETS as readonly string[]).includes(value);
}

export function isEnquiryDeliveryMode(value: unknown): value is EnquiryDeliveryMode {
  return typeof value === 'string' && (ENQUIRY_DELIVERY_MODES as readonly string[]).includes(value);
}

export function isShowcaseManifest(value: unknown): value is ShowcaseManifest {
  if (!isRecord(value) || !Array.isArray(value['demos'])) {
    return false;
  }
  return value['demos'].every(
    (demo) =>
      isRecord(demo) &&
      typeof demo['slug'] === 'string' &&
      /^[a-z0-9-]+$/.test(demo['slug']) &&
      typeof demo['label'] === 'string' &&
      typeof demo['niche'] === 'string' &&
      isLayoutPreset(demo['preset']) &&
      typeof demo['configPath'] === 'string' &&
      isSafeRelativeAssetPath(demo['configPath']) &&
      typeof demo['copyPath'] === 'string' &&
      isSafeRelativeAssetPath(demo['copyPath'])
  );
}

export function isSafeRelativeAssetPath(value: string): boolean {
  return /^assets\/[a-zA-Z0-9._/-]+\.json$/.test(value) && !value.includes('..');
}

export function isSiteConfig(value: unknown): value is SiteConfig {
  if (!isRecord(value) || !isRecord(value['theme']) || !isRecord(value['enquiryForm'])
      || !isRecord(value['api']) || !isRecord(value['booking']) || !Array.isArray(value['enabledModules'])) {
    return false;
  }
  const form = value['enquiryForm'];
  const theme = value['theme'];
  const preset = theme['layoutPreset'];
  const deliveryMode = form['deliveryMode'];
  return typeof value['clientSlug'] === 'string'
    && typeof value['contentSource'] === 'string'
    && Array.isArray(form['fields'])
    && typeof form['submitEndpoint'] === 'string'
    && (deliveryMode === undefined || isEnquiryDeliveryMode(deliveryMode))
    && typeof value['api']['tenantId'] === 'string'
    && typeof value['api']['baseUrl'] === 'string'
    && typeof value['booking']['type'] === 'string'
    && /^#[\da-f]{6}$/i.test(String(theme['primaryColor']))
    && /^#[\da-f]{6}$/i.test(String(theme['secondaryColor']))
    && (preset === undefined || isLayoutPreset(preset))
    && value['enabledModules'].every((item) => isRecord(item)
      && typeof item['id'] === 'string' && typeof item['version'] === 'string');
}

export function isWebsiteCopy(value: unknown): value is WebsiteCopy {
  return isRecord(value)
    && typeof value['clientSlug'] === 'string'
    && isRecord(value['hero'])
    && Array.isArray(value['services'])
    && Array.isArray(value['differentiators'])
    && Array.isArray(value['testimonials'])
    && Array.isArray(value['faq'])
    && isRecord(value['enquiryCta'])
    && isRecord(value['footer']);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
