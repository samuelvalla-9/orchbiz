package com.orchbiz.cli;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic website scaffolding and standalone Angular export.
 * Produces schema-valid site.config.json and a compact copy-brief.json using 0 LLM tokens,
 * and exports a clean, tweakable Angular workspace with demo fixtures stripped.
 */
final class SiteFactory {

    static final Set<String> PRESETS = Set.of("editorial", "modern-clean", "bold-local");
    static final Set<String> DELIVERY_MODES = Set.of("lead-api", "static-webhook", "mailto-fallback");
    private static final Set<String> PUBLIC_TEMPLATE_MODULES = Set.of(
            "business-landing-page",
            "services-and-pricing",
            "enquiry-form",
            "appointment-booking"
    );
    private static final Set<String> EXPORT_SKIP_DIRS = Set.of(
            "node_modules", "dist", ".angular", "test-results", "playwright-report"
    );
    private static final Pattern HEX_COLOR = Pattern.compile("^#[0-9A-Fa-f]{6}$");
    private static final Pattern EMAIL_IN_TEXT = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

    private SiteFactory() { }

    record ScaffoldOptions(
            String preset,
            String apiBaseUrl,
            String bookingUrl,
            String deliveryMode,
            String formEndpoint,
            String phone,
            String whatsapp,
            String mapsUrl
    ) { }

    record ScaffoldResult(ObjectNode siteConfig, ObjectNode copyBrief, String layoutPreset, List<String> warnings) { }

    static ScaffoldResult scaffold(Workspace ws, String slug, JsonNode intake, ScaffoldOptions options) {
        List<String> warnings = new ArrayList<>();
        String preset = resolvePreset(options.preset(), intake);
        String deliveryMode = resolveDeliveryMode(options.deliveryMode());

        ObjectNode config = Workspace.JSON.createObjectNode();
        config.put("clientSlug", slug);

        // Enabled public modules supported by the Angular template
        Set<String> selectedModules = new LinkedHashSet<>();
        selectedModules.add("business-landing-page");
        for (JsonNode m : intake.path("website_modules")) {
            String id = m.asText("");
            if (PUBLIC_TEMPLATE_MODULES.contains(id)) {
                selectedModules.add(id);
            } else if (!id.isBlank()) {
                warnings.add("Module '" + id + "' is not rendered by the public Angular template yet and was omitted from site.config.json.");
            }
        }
        ArrayNode enabledModules = config.putArray("enabledModules");
        for (String id : selectedModules) {
            Path mf = ws.manifest("website", id);
            String version = Files.isRegularFile(mf)
                    ? Workspace.readJson(mf).path("version").asText("0.1.0")
                    : "0.1.0";
            ObjectNode mod = enabledModules.addObject();
            mod.put("id", id);
            mod.put("version", version);
        }

        // Theme tokens + layout preset
        ObjectNode theme = config.putObject("theme");
        ThemeDefaults defaults = ThemeDefaults.forPreset(preset);
        String primary = intake.path("primary_color").asText("").trim();
        String secondary = intake.path("secondary_color").asText("").trim();
        if (!primary.isEmpty() && !HEX_COLOR.matcher(primary).matches()) {
            warnings.add("primary_color '" + primary + "' is not a 6-digit hex color; using preset default " + defaults.primary + ".");
            primary = "";
        }
        if (!secondary.isEmpty() && !HEX_COLOR.matcher(secondary).matches()) {
            warnings.add("secondary_color '" + secondary + "' is not a 6-digit hex color; using preset default " + defaults.secondary + ".");
            secondary = "";
        }
        theme.put("primaryColor", primary.isEmpty() ? defaults.primary : primary.toUpperCase(Locale.ROOT));
        theme.put("secondaryColor", secondary.isEmpty() ? defaults.secondary : secondary.toUpperCase(Locale.ROOT));
        theme.put("neutralColor", defaults.neutral);
        theme.put("backgroundColor", defaults.background);
        theme.put("headingFont", defaults.headingFont);
        theme.put("bodyFont", defaults.bodyFont);
        theme.put("layoutPreset", preset);

        // Assets
        ObjectNode assets = config.putObject("assets");
        String assetUrl = intake.path("logo_and_assets_url").asText("").trim();
        if (!assetUrl.isEmpty() && isHttpUrl(assetUrl)) {
            assets.put("assetFolderUrl", assetUrl);
        }
        assets.put("usesPlaceholders", true);

        config.put("contentSource", "../content/website-copy.json");

        // Enquiry form fields deterministically derived from intake.enquiry_fields
        ObjectNode enquiryForm = config.putObject("enquiryForm");
        enquiryForm.put("deliveryMode", deliveryMode);
        enquiryForm.put("submitEndpoint", resolveSubmitEndpoint(deliveryMode, options.formEndpoint(), intake, warnings));
        enquiryForm.put("consentText", "Your details will be used to respond to this enquiry.");
        ArrayNode fields = enquiryForm.putArray("fields");
        Set<String> usedKeys = new LinkedHashSet<>();
        for (JsonNode rawField : intake.path("enquiry_fields")) {
            String label = rawField.asText("").trim();
            if (label.isEmpty()) continue;
            addInferredField(fields, usedKeys, label);
        }
        // Guarantee at least 2 fields (schema minItems: 2)
        if (fields.size() < 2) {
            if (!usedKeys.contains("full_name")) addInferredField(fields, usedKeys, "Full Name");
            if (!usedKeys.contains("email")) addInferredField(fields, usedKeys, "Email");
        }

        // Booking configuration aligned with Angular template's supported booking modes
        ObjectNode booking = config.putObject("booking");
        String intakeBooking = intake.path("booking_calendar_type").asText("Manual Follow-up Only").trim();
        String hours = intake.path("business_hours").asText("").trim();
        String bookingUrl = options.bookingUrl();
        if ("Calendly Link".equals(intakeBooking) && bookingUrl != null && isHttpUrl(bookingUrl)) {
            booking.put("type", "Calendly Link");
            booking.put("url", bookingUrl);
        } else {
            if (!"Manual Follow-up Only".equals(intakeBooking)) {
                warnings.add("booking_calendar_type '" + intakeBooking + "' is not yet directly supported in the public template"
                        + ("Calendly Link".equals(intakeBooking) ? " without --booking-url" : "")
                        + "; defaulted booking.type to 'Manual Follow-up Only'.");
            }
            booking.put("type", "Manual Follow-up Only");
        }
        if (!hours.isEmpty()) {
            booking.put("businessHours", hours);
        }

        // API configuration
        ObjectNode api = config.putObject("api");
        api.put("baseUrl", options.apiBaseUrl() != null ? options.apiBaseUrl() : "");
        api.put("tenantId", slug);

        // Optional small-business quick contact actions
        String businessName = intake.path("business_name").asText(slug).trim();
        boolean hasPhone = options.phone() != null && !options.phone().isBlank();
        boolean hasWhatsapp = options.whatsapp() != null && !options.whatsapp().isBlank();
        boolean hasMaps = options.mapsUrl() != null && !options.mapsUrl().isBlank();
        if (hasPhone || hasWhatsapp || hasMaps) {
            ObjectNode actions = config.putObject("contactActions");
            if (hasPhone) actions.put("phone", options.phone().trim());
            if (hasWhatsapp) {
                actions.put("whatsappNumber", options.whatsapp().trim());
                actions.put("whatsappPrefill", "Hello " + businessName + ", I would like to enquire about your services.");
            }
            if (hasMaps) actions.put("mapsUrl", options.mapsUrl().trim());
            actions.put("showStickyMobileBar", true);
        }

        // SEO metadata
        String tagline = intake.path("tagline").asText("").trim();
        String summary = intake.path("business_summary").asText("").trim();
        ObjectNode seo = config.putObject("seo");
        String seoTitle = tagline.isEmpty() ? businessName : businessName + " | " + tagline;
        seo.put("title", truncate(seoTitle, 70));
        seo.put("description", truncate(summary.isEmpty() ? businessName : summary, 170));

        // Minimal token-focused copy-brief.json for single-shot LLM copy generation
        ObjectNode brief = Workspace.JSON.createObjectNode();
        brief.put("clientSlug", slug);
        brief.put("businessName", businessName);
        brief.put("niche", intake.path("business_niche").asText("").trim());
        if (!tagline.isEmpty()) brief.put("tagline", tagline);
        brief.put("summary", summary);
        brief.put("targetAudience", intake.path("target_audience").asText("").trim());
        brief.put("location", intake.path("primary_location").asText("").trim());
        if (!hours.isEmpty()) brief.put("businessHours", hours);
        brief.put("brandTone", intake.path("brand_tone").asText("").trim());
        brief.put("layoutPreset", preset);
        brief.put("primaryCta", intake.path("primary_cta").asText("").trim());
        brief.put("coreOfferings", intake.path("core_offerings").asText("").trim());
        brief.put("keyDifferentiators", intake.path("key_differentiators").asText("").trim());
        String testimonials = intake.path("verified_testimonials").asText("").trim();
        brief.put("verifiedTestimonials", testimonials);
        String faqs = intake.path("top_faqs").asText("").trim();
        if (!faqs.isEmpty()) brief.put("topFaqs", faqs);
        String recipients = intake.path("notification_recipients").asText("").trim();
        if (!recipients.isEmpty()) brief.put("contactEmailHint", recipients);
        brief.set("enabledPublicModules", enabledModules.deepCopy());

        return new ScaffoldResult(config, brief, preset, warnings);
    }

    static String resolveDeliveryMode(String requestedMode) {
        if (requestedMode == null || requestedMode.isBlank()) {
            return "lead-api";
        }
        String normalized = requestedMode.trim().toLowerCase(Locale.ROOT);
        if (!DELIVERY_MODES.contains(normalized)) {
            throw new CliException("Unknown delivery mode '" + requestedMode
                    + "'. Choose one of: lead-api, static-webhook, mailto-fallback.");
        }
        return normalized;
    }

    private static String resolveSubmitEndpoint(String deliveryMode, String formEndpoint, JsonNode intake, List<String> warnings) {
        if ("static-webhook".equals(deliveryMode)) {
            if (formEndpoint == null || !formEndpoint.trim().startsWith("https://")) {
                throw new CliException("--delivery-mode static-webhook requires --form-endpoint with an https:// URL (e.g. Formspree or Web3Forms).");
            }
            return formEndpoint.trim();
        }
        if ("mailto-fallback".equals(deliveryMode)) {
            if (formEndpoint != null && !formEndpoint.isBlank()) {
                String trimmed = formEndpoint.trim();
                return trimmed.toLowerCase(Locale.ROOT).startsWith("mailto:") ? trimmed : "mailto:" + trimmed;
            }
            Matcher m = EMAIL_IN_TEXT.matcher(intake.path("notification_recipients").asText(""));
            if (m.find()) {
                return "mailto:" + m.group();
            }
            warnings.add("No email address found in intake.notification_recipients; set enquiryForm.submitEndpoint to mailto:<email> before launch.");
            return "mailto:hello@example.com";
        }
        return "/api/leads";
    }

    static String resolvePreset(String requestedPreset, JsonNode intake) {
        if (requestedPreset != null && !requestedPreset.isBlank()) {
            String normalized = requestedPreset.trim().toLowerCase(Locale.ROOT);
            if (!PRESETS.contains(normalized)) {
                throw new CliException("Unknown layout preset '" + requestedPreset + "'. Choose one of: editorial, modern-clean, bold-local.");
            }
            return normalized;
        }
        String text = (intake.path("business_niche").asText("") + " " + intake.path("brand_tone").asText(""))
                .toLowerCase(Locale.ROOT);
        if (containsAny(text, "clinic", "dental", "medical", "health", "physio", "therapy", "doctor", "saas", "tech", "software", "modern", "minimal")) {
            return "modern-clean";
        }
        if (containsAny(text, "bakery", "cafe", "coffee", "restaurant", "food", "catering", "salon", "barber", "gym", "fitness", "plumber", "contractor", "craft", "bold")) {
            return "bold-local";
        }
        return "editorial";
    }

    static int exportSite(Workspace ws, String slug, Path siteConfigPath, Path websiteCopyPath,
                          Path outDir, boolean force) throws IOException {
        Path templateDir = ws.websiteTemplateDir();
        if (!Files.isDirectory(templateDir)) {
            throw new CliException("Website template not found at " + ws.relative(templateDir));
        }

        Path absOut = outDir.toAbsolutePath().normalize();
        if (absOut.equals(ws.root()) || absOut.startsWith(ws.catalogue()) || absOut.startsWith(ws.root().resolve("platform"))) {
            throw new CliException("Refusing to export into a protected repository directory: " + absOut);
        }
        if (Files.exists(absOut)) {
            if (!Files.isDirectory(absOut)) {
                throw new CliException("Output path exists and is not a directory: " + absOut);
            }
            boolean nonEmpty;
            try (var stream = Files.list(absOut)) {
                nonEmpty = stream.findAny().isPresent();
            }
            if (nonEmpty && !force) {
                throw new CliException("Output directory '" + absOut + "' is not empty; pass --force to overwrite.");
            }
        }
        Files.createDirectories(absOut);

        final int[] copied = {0};
        Files.walkFileTree(templateDir, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) throws IOException {
                if (!dir.equals(templateDir)) {
                    String name = dir.getFileName().toString();
                    String rel = templateDir.relativize(dir).toString().replace('\\', '/');
                    if (EXPORT_SKIP_DIRS.contains(name) || rel.equals("public/assets/demos") || rel.startsWith("public/assets/demos/")) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                }
                Files.createDirectories(absOut.resolve(templateDir.relativize(dir).toString()));
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                String rel = templateDir.relativize(file).toString().replace('\\', '/');
                if (rel.equals("public/assets/showcase.json")) {
                    return FileVisitResult.CONTINUE;
                }
                Path target = absOut.resolve(rel);
                Files.createDirectories(target.getParent());
                Files.copy(file, target, StandardCopyOption.REPLACE_EXISTING);
                copied[0]++;
                return FileVisitResult.CONTINUE;
            }
        });

        // Clean any leftover showcase artifacts if --force overwrote a previous directory
        Files.deleteIfExists(absOut.resolve("public/assets/showcase.json"));
        deleteTreeIfExists(absOut.resolve("public/assets/demos"));

        // Inject client site.config.json and website-copy.json
        JsonNode siteConfig = Workspace.readJson(siteConfigPath);
        JsonNode websiteCopy = Workspace.readJson(websiteCopyPath);
        Workspace.writeJson(absOut.resolve("public/assets/site.config.json"), siteConfig);
        Workspace.writeJson(absOut.resolve("public/assets/website-copy.json"), websiteCopy);

        // Personalize package.json name
        Path pkgPath = absOut.resolve("package.json");
        if (Files.isRegularFile(pkgPath)) {
            ObjectNode pkg = (ObjectNode) Workspace.readJson(pkgPath);
            pkg.put("name", slug + "-website");
            Workspace.writeJson(pkgPath, pkg);
        }

        // Personalize index.html SEO title & description for instant pre-hydration metadata
        Path indexHtml = absOut.resolve("src/index.html");
        if (Files.isRegularFile(indexHtml)) {
            String businessName = websiteCopy.path("footer").path("businessName").asText(slug);
            String title = websiteCopy.path("seo").path("title").asText(businessName);
            String desc = websiteCopy.path("seo").path("description").asText("Website for " + businessName);
            String html = Files.readString(indexHtml, StandardCharsets.UTF_8);
            html = html.replaceFirst("<title>[^<]*</title>",
                    Matcher.quoteReplacement("<title>" + escapeHtml(title) + "</title>"));
            html = html.replaceFirst(
                    "<meta name=\"description\" content=\"[^\"]*\">",
                    Matcher.quoteReplacement("<meta name=\"description\" content=\"" + escapeHtml(desc) + "\">")
            );
            Files.writeString(indexHtml, html, StandardCharsets.UTF_8);
        }

        // Write concise standalone handover/tweak README
        String businessName = websiteCopy.path("footer").path("businessName").asText(slug);
        String preset = siteConfig.path("theme").path("layoutPreset").asText("editorial");
        String exportReadme = """
                # %s — Standalone Website Export

                Exported by `orchbiz export-site` for client `%s` (preset: `%s`).
                This is a standard, standalone Angular 21 application you can tweak visually, deploy to any static host, and upgrade to production.

                ## Quickstart (Node 24 LTS)

                ```sh
                npm ci
                npm start
                ```

                Open http://localhost:4200 to preview locally.

                ## Where to tweak

                - **Copy, services & FAQs:** `public/assets/website-copy.json`
                - **Theme colors, fonts, layout preset & form fields:** `public/assets/site.config.json`
                - **Layout presets & styling:** `src/styles.scss` and `src/app/app.scss`
                - **Page structure & components:** `src/app/app.html` and `src/app/app.ts`

                ## Production Build & Static Hosting

                ```sh
                npm run build
                ```

                Deploy `dist/orchbiz-website-template/browser/` to Vercel, Netlify, Cloudflare Pages, or GitHub Pages.
                To connect the OrchBiz Lead API later, set `api.baseUrl` in `public/assets/site.config.json` to your deployed API URL and register tenant `%s`.
                """.formatted(businessName, slug, preset, slug);
        Files.writeString(absOut.resolve("EXPORT-README.md"), exportReadme, StandardCharsets.UTF_8);
        return copied[0];
    }

    private static void addInferredField(ArrayNode fields, Set<String> usedKeys, String rawLabel) {
        String lower = rawLabel.toLowerCase(Locale.ROOT);
        String key;
        String type;
        boolean required;
        ObjectNode validation = Workspace.JSON.createObjectNode();

        if (lower.contains("email")) {
            key = uniqueKey(usedKeys, "email");
            type = "email";
            required = true;
            validation.put("maxLength", 320);
        } else if (lower.contains("phone") || lower.contains("whatsapp") || lower.contains("mobile") || lower.contains("tel")) {
            key = uniqueKey(usedKeys, "phone");
            type = "tel";
            required = true;
            validation.put("maxLength", 32);
        } else if (lower.equals("name") || lower.contains("full name") || lower.contains("your name")) {
            key = uniqueKey(usedKeys, "full_name");
            type = "text";
            required = true;
            validation.put("minLength", 2);
            validation.put("maxLength", 120);
        } else if (lower.contains("message") || lower.contains("notes") || lower.contains("details") || lower.contains("comment")) {
            key = uniqueKey(usedKeys, slugifyKey(rawLabel, "message"));
            type = "textarea";
            required = false;
            validation.put("maxLength", 2000);
        } else if (lower.contains("date")) {
            key = uniqueKey(usedKeys, slugifyKey(rawLabel, "preferred_date"));
            type = "date";
            required = false;
        } else {
            key = uniqueKey(usedKeys, slugifyKey(rawLabel, "field"));
            type = "text";
            required = false;
            validation.put("maxLength", 200);
        }

        ObjectNode field = fields.addObject();
        field.put("name", key);
        field.put("label", rawLabel);
        field.put("type", type);
        field.put("required", required);
        field.set("validation", validation);
    }

    private static String slugifyKey(String label, String fallback) {
        String cleaned = label.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
        if (cleaned.isEmpty() || !Character.isLetter(cleaned.charAt(0))) {
            return fallback;
        }
        return cleaned.length() > 40 ? cleaned.substring(0, 40) : cleaned;
    }

    private static String uniqueKey(Set<String> used, String candidate) {
        String key = candidate;
        int n = 2;
        while (!used.add(key)) {
            key = candidate + "_" + n++;
        }
        return key;
    }

    private static boolean containsAny(String haystack, String... needles) {
        for (String needle : needles) {
            if (haystack.contains(needle)) return true;
        }
        return false;
    }

    private static boolean isHttpUrl(String value) {
        String lower = value.toLowerCase(Locale.ROOT);
        return lower.startsWith("https://") || lower.startsWith("http://localhost") || lower.startsWith("http://127.0.0.1");
    }

    private static String truncate(String s, int maxLen) {
        if (s.length() <= maxLen) return s;
        return s.substring(0, maxLen - 3).trim() + "...";
    }

    private static String escapeHtml(String s) {
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }

    private static void deleteTreeIfExists(Path dir) throws IOException {
        if (!Files.exists(dir)) return;
        Files.walkFileTree(dir, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                Files.deleteIfExists(file);
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult postVisitDirectory(Path d, IOException exc) throws IOException {
                Files.deleteIfExists(d);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    private record ThemeDefaults(String primary, String secondary, String neutral, String background,
                                 String headingFont, String bodyFont) {
        static ThemeDefaults forPreset(String preset) {
            return switch (preset) {
                case "modern-clean" -> new ThemeDefaults(
                        "#0F4C5C", "#197278", "#1E293B", "#F0F7F8",
                        "'Trebuchet MS', 'Segoe UI', sans-serif", "'Segoe UI', Arial, sans-serif");
                case "bold-local" -> new ThemeDefaults(
                        "#3B2314", "#9E4722", "#2B1D14", "#FBF6EF",
                        "Georgia, 'Times New Roman', serif", "Verdana, sans-serif");
                default -> new ThemeDefaults(
                        "#263B63", "#B87842", "#253047", "#F5F3EF",
                        "Georgia, serif", "Arial, sans-serif");
            };
        }
    }
}
