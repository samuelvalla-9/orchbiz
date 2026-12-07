import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { FormRecord, ReactiveFormsModule, UntypedFormControl, ValidatorFn, Validators } from '@angular/forms';
import { catchError, forkJoin, of } from 'rxjs';
import { LaCremePreorderComponent } from './lacreme-preorder/lacreme-preorder';
import {
  EnquiryDeliveryMode,
  isShowcaseManifest,
  isSiteConfig,
  isWebsiteCopy,
  LayoutPreset,
  ShowcaseDemo,
  SiteConfig,
  SiteField,
  WebsiteCopy
} from './site-model';

const DEFAULT_CONFIG_PATH = 'assets/site.config.json';
const DEFAULT_COPY_PATH = 'assets/website-copy.json';
const SHOWCASE_MANIFEST_PATH = 'assets/showcase.json';
const IGNORED_MONOGRAM_WORDS = new Set(['and', 'of', 'the', 'for', '&']);
const SAFE_PHONE = /^\+?[0-9()\s-]{7,24}$/;
const SAFE_WHATSAPP = /^\+?[0-9\s-]{7,20}$/;

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule, LaCremePreorderComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit {
  private readonly http = inject(HttpClient);

  private readonly siteConfig = signal<SiteConfig | null>(null);
  private readonly websiteCopy = signal<WebsiteCopy | null>(null);
  private readonly demos = signal<ShowcaseDemo[]>([]);
  private readonly currentDemoSlug = signal<string | null>(null);
  private readonly isLoading = signal(true);
  private readonly configErrorMessage = signal('');
  private readonly isSubmitting = signal(false);
  private readonly submissionErrorMessage = signal('');
  private readonly submissionNoticeMessage = signal('');
  private readonly mailtoDraftUrl = signal<string | null>(null);
  private readonly wasSubmitted = signal(false);
  private readonly laCremeRoute = signal(this.detectLaCremeRoute());
  private readonly honeypot = viewChild<ElementRef<HTMLInputElement>>('honeypot');

  protected get config(): SiteConfig | null {
    return this.siteConfig();
  }

  protected get copy(): WebsiteCopy | null {
    return this.websiteCopy();
  }

  protected get showcaseDemos(): ShowcaseDemo[] {
    return this.demos();
  }

  protected get activeDemoSlug(): string | null {
    return this.currentDemoSlug();
  }

  protected get loading(): boolean {
    return this.isLoading();
  }

  protected get configError(): string {
    return this.configErrorMessage();
  }

  protected get submitting(): boolean {
    return this.isSubmitting();
  }

  protected get submissionError(): string {
    return this.submissionErrorMessage();
  }

  protected get submissionNotice(): string {
    return this.submissionNoticeMessage();
  }

  protected get mailtoUrl(): string | null {
    return this.mailtoDraftUrl();
  }

  protected get submitted(): boolean {
    return this.wasSubmitted();
  }

  protected get isLaCremeRoute(): boolean {
    return this.laCremeRoute();
  }

  protected form = new FormRecord<UntypedFormControl>({});

  ngOnInit(): void {
    if (this.laCremeRoute()) {
      this.isLoading.set(false);
      return;
    }
    this.http
      .get<unknown>(SHOWCASE_MANIFEST_PATH)
      .pipe(catchError(() => of(null)))
      .subscribe((manifest) => {
        if (isShowcaseManifest(manifest) && manifest.demos.length > 0) {
          this.demos.set(manifest.demos);
          const requestedSlug = this.readDemoQueryParam();
          const selected =
            manifest.demos.find((demo) => demo.slug === requestedSlug) ?? manifest.demos[0];
          this.currentDemoSlug.set(selected.slug);
          this.loadSiteFiles(selected.configPath, selected.copyPath);
          return;
        }
        this.loadSiteFiles(DEFAULT_CONFIG_PATH, DEFAULT_COPY_PATH);
      });
  }

  protected selectDemo(demo: ShowcaseDemo): void {
    if (demo.slug === this.currentDemoSlug() && !this.configError) {
      return;
    }
    this.currentDemoSlug.set(demo.slug);
    this.updateDemoQueryParam(demo.slug);
    this.loadSiteFiles(demo.configPath, demo.copyPath);
  }

  protected layoutPreset(): LayoutPreset {
    return this.config?.theme.layoutPreset ?? 'editorial';
  }

  protected deliveryMode(): EnquiryDeliveryMode {
    return this.config?.enquiryForm.deliveryMode ?? 'lead-api';
  }

  protected heroImageUrl(): string | null {
    return this.safeAssetUrl(this.config?.assets?.heroImageUrl);
  }

  protected logoUrl(): string | null {
    return this.safeAssetUrl(this.config?.assets?.logoUrl);
  }

  protected callHref(): string | null {
    const raw = this.config?.contactActions?.phone?.trim();
    if (!raw || !SAFE_PHONE.test(raw)) {
      return null;
    }
    const normalized = raw.replace(/[\s()-]/g, '');
    return normalized.length >= 7 ? `tel:${normalized}` : null;
  }

  protected whatsappHref(): string | null {
    const raw = this.config?.contactActions?.whatsappNumber?.trim();
    if (!raw || !SAFE_WHATSAPP.test(raw)) {
      return null;
    }
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7) {
      return null;
    }
    const prefill = this.config?.contactActions?.whatsappPrefill?.trim();
    const query = prefill ? `?text=${encodeURIComponent(prefill)}` : '';
    return `https://wa.me/${digits}${query}`;
  }

  protected mapsHref(): string | null {
    const value = this.config?.contactActions?.mapsUrl?.trim();
    if (!value) {
      return null;
    }
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.toString() : null;
    } catch {
      return null;
    }
  }

  protected showMobileActionBar(): boolean {
    if (this.config?.contactActions?.showStickyMobileBar === false) {
      return false;
    }
    return Boolean(this.callHref() || this.whatsappHref() || this.mapsHref());
  }

  protected heroMonogram(): string {
    const rawName = this.copy?.footer.businessName ?? '';
    const cleaned = rawName.replace(/\([^)]*\)/g, ' ').trim();
    const words = cleaned
      .split(/[\s-]+/)
      .map((word) => word.replace(/[^A-Za-z0-9&]/g, ''))
      .filter((word) => word.length > 0 && !IGNORED_MONOGRAM_WORDS.has(word.toLowerCase()));
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
    return 'OB';
  }

  protected hasModule(id: string): boolean {
    return this.config?.enabledModules.some((module) => module.id === id) ?? false;
  }

  protected fieldError(field: SiteField): string {
    const control = this.form.controls[field.name];
    if (!control || !control.touched || !control.errors) {
      return '';
    }
    if (control.hasError('required')) {
      return `${field.label} is required.`;
    }
    if (control.hasError('email')) {
      return 'Enter a valid email address.';
    }
    if (control.hasError('minlength')) {
      return `${field.label} is too short.`;
    }
    if (control.hasError('maxlength')) {
      return `${field.label} is too long.`;
    }
    if (control.hasError('pattern')) {
      return `${field.label} has an invalid format.`;
    }
    return `${field.label} is invalid.`;
  }

  protected submit(): void {
    if (!this.config || this.form.invalid || this.submitting) {
      this.form.markAllAsTouched();
      return;
    }
    this.isSubmitting.set(true);
    this.submissionErrorMessage.set('');
    this.submissionNoticeMessage.set('');
    this.mailtoDraftUrl.set(null);
    this.wasSubmitted.set(false);

    // The API silently discards submissions whose `_hp` spam-trap value is non-empty.
    const fields = { ...this.form.getRawValue(), _hp: this.honeypot()?.nativeElement.value ?? '' };
    const mode = this.deliveryMode();

    if (mode === 'mailto-fallback') {
      this.handleMailtoFallback(this.config, fields);
      return;
    }

    if (mode === 'static-webhook') {
      this.handleStaticWebhook(this.config, fields);
      return;
    }

    const payload = {
      tenantId: this.config.api.tenantId,
      submittedAt: new Date().toISOString(),
      sourcePage: window.location.pathname,
      fields
    };

    let endpoint: string;
    try {
      endpoint = this.resolveEndpoint(this.config);
    } catch {
      this.isSubmitting.set(false);
      this.submissionErrorMessage.set('The enquiry service is not configured. Please contact the website operator.');
      return;
    }

    this.http.post<{ duplicate?: boolean }>(endpoint, payload).subscribe({
      next: (response) => {
        this.wasSubmitted.set(true);
        this.isSubmitting.set(false);
        if (response.duplicate) {
          this.submissionNoticeMessage.set('We already received your enquiry and have added your latest details.');
        } else {
          this.resetForm();
        }
      },
      error: (error: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.submissionErrorMessage.set(this.messageFor(error));
      }
    });
  }

  private handleStaticWebhook(config: SiteConfig, fields: Record<string, unknown>): void {
    const endpoint = this.safeWebhookUrl(config.enquiryForm.submitEndpoint);
    if (!endpoint) {
      this.isSubmitting.set(false);
      this.submissionErrorMessage.set('The form webhook URL is not configured. Please contact the website operator.');
      return;
    }
    const payload = {
      businessSlug: config.clientSlug,
      submittedAt: new Date().toISOString(),
      sourcePage: window.location.pathname,
      ...fields
    };
    this.http.post<unknown>(endpoint, payload, { headers: { Accept: 'application/json' } }).subscribe({
      next: () => {
        this.wasSubmitted.set(true);
        this.isSubmitting.set(false);
        this.resetForm();
      },
      error: (error: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.submissionErrorMessage.set(this.messageFor(error));
      }
    });
  }

  private handleMailtoFallback(config: SiteConfig, fields: Record<string, unknown>): void {
    const endpoint = config.enquiryForm.submitEndpoint.trim();
    const recipient = endpoint.toLowerCase().startsWith('mailto:')
      ? endpoint.slice('mailto:'.length).split('?')[0].trim()
      : (this.copy?.footer.contactEmail?.trim() ?? '');
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      this.isSubmitting.set(false);
      this.submissionErrorMessage.set('No contact email is configured for this form. Please contact the website operator.');
      return;
    }
    const businessName = this.copy?.footer.businessName ?? config.clientSlug;
    const subject = `Website enquiry — ${businessName}`;
    const bodyLines = config.enquiryForm.fields.map((field) => {
      const value = fields[field.name];
      return `${field.label}: ${value === undefined || value === null || value === '' ? '-' : String(value)}`;
    });
    const href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
    this.mailtoDraftUrl.set(href);
    this.submissionNoticeMessage.set(
      'Your enquiry draft is ready for your email app. Nothing has been stored on a server yet—use the button below to send it.'
    );
    this.isSubmitting.set(false);
  }

  private safeWebhookUrl(value: string): string | null {
    if (!value || value.includes('${')) {
      return null;
    }
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
        ? url.toString()
        : null;
    } catch {
      return null;
    }
  }

  private loadSiteFiles(configPath: string, copyPath: string): void {
    this.isLoading.set(true);
    this.configErrorMessage.set('');
    this.submissionErrorMessage.set('');
    this.submissionNoticeMessage.set('');
    this.mailtoDraftUrl.set(null);
    this.wasSubmitted.set(false);
    this.isSubmitting.set(false);

    forkJoin([
      this.http.get<unknown>(configPath),
      this.http.get<unknown>(copyPath)
    ]).subscribe({
      next: ([config, copy]) => {
        if (!isSiteConfig(config) || !isWebsiteCopy(copy) || config.clientSlug !== copy.clientSlug
          || config.api.tenantId !== config.clientSlug || !this.hasPublicModule(config, 'business-landing-page')
          || !this.hasSupportedVersions(config) || !this.hasSupportedBooking(config)) {
          this.siteConfig.set(null);
          this.websiteCopy.set(null);
          this.configErrorMessage.set('The website configuration is invalid or does not match its content.');
          this.isLoading.set(false);
          return;
        }
        this.siteConfig.set(config);
        this.websiteCopy.set(copy);
        this.setTheme(config);
        this.setPageMetadata(copy);
        this.createForm(config.enquiryForm.fields);
        this.isLoading.set(false);
      },
      error: () => {
        this.siteConfig.set(null);
        this.websiteCopy.set(null);
        this.configErrorMessage.set('Website content is unavailable. Please try again later.');
        this.isLoading.set(false);
      }
    });
  }

  private readDemoQueryParam(): string | null {
    try {
      const slug = new URLSearchParams(window.location.search).get('demo');
      return slug && /^[a-z0-9-]+$/.test(slug) ? slug : null;
    } catch {
      return null;
    }
  }

  private detectLaCremeRoute(): boolean {
    try {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (path === '/lacreme' || path.endsWith('/lacreme')) {
        return true;
      }
      return this.readDemoQueryParam() === 'lacreme';
    } catch {
      return false;
    }
  }

  private updateDemoQueryParam(slug: string): void {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('demo', slug);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API errors in restricted environments.
    }
  }

  private createForm(fields: SiteField[]): void {
    const nextForm = new FormRecord<UntypedFormControl>({});
    for (const field of fields) {
      const validators: ValidatorFn[] = [];
      if (field.required) {
        validators.push(field.type === 'checkbox' ? Validators.requiredTrue : Validators.required);
      }
      if (field.type === 'email') {
        validators.push(Validators.email);
      }
      if (field.validation?.minLength !== undefined) {
        validators.push(Validators.minLength(field.validation.minLength));
      }
      if (field.validation?.maxLength !== undefined) {
        validators.push(Validators.maxLength(field.validation.maxLength));
      }
      if (field.validation?.pattern) {
        validators.push(Validators.pattern(field.validation.pattern));
      }
      nextForm.addControl(field.name, new UntypedFormControl(
        field.type === 'checkbox' ? false : '',
        { validators, nonNullable: true }
      ));
    }
    this.form = nextForm;
  }

  private resetForm(): void {
    const emptyValues = Object.fromEntries(
      (this.config?.enquiryForm.fields ?? []).map((field) => [field.name, field.type === 'checkbox' ? false : ''])
    );
    this.form.reset(emptyValues);
    const honeypot = this.honeypot();
    if (honeypot) {
      honeypot.nativeElement.value = '';
    }
  }

  private resolveEndpoint(config: SiteConfig): string {
    const endpoint = config.enquiryForm.submitEndpoint;
    if (/^https?:\/\//i.test(endpoint)) {
      return endpoint;
    }
    const baseUrl = config.api.baseUrl;
    if (baseUrl.includes('${')) {
      throw new Error('Replace the API_BASE_URL placeholder in the deployed site configuration.');
    }
    return new URL(endpoint, baseUrl || window.location.origin).toString();
  }

  private messageFor(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'We could not reach the enquiry service. Check your connection and try again.';
    }
    if (error.status === 400) {
      return 'Some details need attention. Please review the form and try again.';
    }
    if (error.status === 403) {
      return 'This enquiry form is not accepting submissions right now.';
    }
    if (error.status === 429) {
      return 'There have been too many attempts. Please wait a moment before trying again.';
    }
    return 'We could not submit your enquiry right now. Please try again later.';
  }

  private hasPublicModule(config: SiteConfig, id: string): boolean {
    return config.enabledModules.some((module) => module.id === id);
  }

  protected bookingLink(): string | null {
    const value = this.config?.booking.url;
    if (!value) {
      return null;
    }
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
        ? url.toString()
        : null;
    } catch {
      return null;
    }
  }

  private safeAssetUrl(value?: string): string | null {
    if (!value) {
      return null;
    }
    if (/^(\/)?assets\/[a-zA-Z0-9._/-]+$/.test(value) && !value.includes('..')) {
      return value;
    }
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
        ? url.toString()
        : null;
    } catch {
      return null;
    }
  }

  private hasSupportedVersions(config: SiteConfig): boolean {
    const supported: Record<string, string> = {
      'business-landing-page': '0.1.0',
      'services-and-pricing': '0.1.0',
      'enquiry-form': '0.1.0',
      'appointment-booking': '0.1.0'
    };
    return config.enabledModules.every((module) => supported[module.id] === module.version);
  }

  private hasSupportedBooking(config: SiteConfig): boolean {
    return config.booking.type === 'Manual Follow-up Only'
      || (config.booking.type === 'Calendly Link' && this.validBookingUrl(config.booking.url));
  }

  private validBookingUrl(value?: string): boolean {
    if (!value) {
      return false;
    }
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
        ? true
        : false;
    } catch {
      return false;
    }
  }

  private setTheme(config: SiteConfig): void {
    const root = document.documentElement;
    root.dataset['layout'] = config.theme.layoutPreset ?? 'editorial';
    root.style.setProperty('--brand-primary', config.theme.primaryColor);
    root.style.setProperty('--brand-secondary', config.theme.secondaryColor);
    root.style.setProperty('--brand-neutral', config.theme.neutralColor ?? '#253047');
    root.style.setProperty('--brand-background', config.theme.backgroundColor ?? '#f7f8fb');
    root.style.setProperty('--heading-font', this.safeFont(config.theme.headingFont, 'Georgia, serif'));
    root.style.setProperty('--body-font', this.safeFont(config.theme.bodyFont, 'Arial, sans-serif'));
  }

  private safeFont(value: string | undefined, fallback: string): string {
    return value && /^[\w\s"',-]+$/.test(value) ? value : fallback;
  }

  private setPageMetadata(copy: WebsiteCopy): void {
    if (copy.seo?.title) {
      document.title = copy.seo.title;
    } else {
      document.title = copy.footer.businessName;
    }
    if (copy.seo?.description) {
      let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
      if (!description) {
        description = document.createElement('meta');
        description.name = 'description';
        document.head.append(description);
      }
      description.content = copy.seo.description;
    }
  }
}
