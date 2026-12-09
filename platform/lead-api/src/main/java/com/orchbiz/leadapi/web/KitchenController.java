package com.orchbiz.leadapi.web;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.orchbiz.leadapi.kitchen.KitchenService;
import com.orchbiz.leadapi.kitchen.KitchenStatePayload;

/**
 * Per-tenant kitchen menu, daily batch caps, and booking counts.
 * GET is public read-only for customer storefronts; verify and PUT require the owner's X-Kitchen-Passcode header.
 */
@RestController
@RequestMapping("/api/tenants/{tenantId}/kitchen")
public class KitchenController {

    public static final String PASSCODE_HEADER = "X-Kitchen-Passcode";

    private final KitchenService service;

    public KitchenController(KitchenService service) {
        this.service = service;
    }

    @GetMapping
    public KitchenService.KitchenView get(@PathVariable String tenantId) {
        return service.getState(tenantId);
    }

    @PostMapping("/verify")
    public Map<String, Object> verify(
            @PathVariable String tenantId,
            @RequestHeader(value = PASSCODE_HEADER, required = false) String passcode) {
        service.verifyPasscode(tenantId, passcode);
        return Map.of("authenticated", true);
    }

    @PutMapping(consumes = "application/json")
    public KitchenService.KitchenView update(
            @PathVariable String tenantId,
            @RequestHeader(value = PASSCODE_HEADER, required = false) String passcode,
            @RequestBody KitchenStatePayload payload) {
        return service.saveState(tenantId, passcode, payload);
    }
}
