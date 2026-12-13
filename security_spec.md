# Security Specification — Multi-Tenant Shoppable SaaS

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be created, read, or updated by `request.auth.uid == userId` with a verified email (`email_verified == true`). Its `plan` must start as `'starter'` and cannot be escalated by the user.
2. A `Store` at `/stores/{storeId}` cannot exist without `ownerId == request.auth.uid` matching a verified user, and `id == storeId`. `ownerId` and `createdAt` are immutable after creation.
3. Public reads on `/stores/{storeId}` are restricted to single-document `get` only when `resource.data.isPublished == true` (zero PII stored in `stores`), while `list` is strictly scoped to `resource.data.ownerId == request.auth.uid`.
4. A `StoreScene` at `/stores/{storeId}/scenes/{sceneId}` must belong to an existing parent `Store` owned by `request.auth.uid` (verified via `get()`), with `storeId == storeId`, `ownerId == request.auth.uid`, and `products` strictly bounded to `<= 40` items.
5. `StoreIntegrationConfig` at `/stores/{storeId}/private/{configId}` (containing `webhookSecret`) and `CatalogProduct` at `/stores/{storeId}/catalog/{itemId}` are strictly owner-only via parent store `get()` ownership check; never readable by public visitors.
6. All document IDs (`userId`, `storeId`, `sceneId`, `configId`, `itemId`) must match `^[a-zA-Z0-9_-]+$` and length `<= 128`.
7. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **Unverified email create**: Creating `/users/u1` with `email_verified: false`.
2. **Self-assigned plan escalation**: Creating `/users/u1` with `plan: 'enterprise'` instead of `'starter'`.
3. **Cross-user PII read**: User `u2` reading `/users/u1`.
4. **Shadow field injection on Store**: Creating `/stores/s1` with extra field `isAdminVerified: true`.
5. **Identity spoofing on Store**: User `u2` creating `/stores/s1` with `ownerId: 'u1'`.
6. **Blanket store list scraping**: User `u2` listing `/stores` without `ownerId == 'u2'`.
7. **Unpublished store public read**: Unauthenticated visitor reading `/stores/s1` where `isPublished: false`.
8. **Immutable owner hijack on update**: User `u1` updating `/stores/s1` to change `ownerId` to `'u2'`.
9. **Client-forged timestamp**: Creating `/stores/s1` with `createdAt` different from `request.time`.
10. **ID poisoning**: Creating `/stores/../../bad` or a 300-character document ID.
11. **Oversized scene product array**: Creating `/stores/s1/scenes/sc1` with 41 items in `products` or malformed `products[0]`.
12. **Private webhook secret leak**: Unauthenticated visitor or `u2` reading `/stores/s1/private/integrations`.
