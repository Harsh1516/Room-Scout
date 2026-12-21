# Stay In — Safe Aadhaar Document Migration Plan (Cloudinary Free)

> **Important:** Do NOT run this migration without explicit approval and a verified database backup.

## 1. Current State
- **New Uploads (`imageSecurity.js`)**: All new Aadhaar uploads under `stayin/aadhar` now upload with `type: 'authenticated'` and `flags: 'strip_profile'`. Clients receive short-lived (`300s`) signed URLs via `resolveAuthorizedAadharUrl()` and `GET /api/bookings/:id/aadhar-photo`.
- **Legacy Uploads**: Existing bookings in MongoDB may reference older Cloudinary `type: 'upload'` URLs (`https://res.cloudinary.com/<cloud>/image/upload/.../stayin/aadhar/rs_*.webp`), which remain cached on public Cloudinary CDN URLs until migrated and invalidated.

## 2. Non-Destructive Migration Steps
1. **Backup MongoDB First**:
   ```bash
   mongodump --uri="$MONGO_URI" --collection=bookings --out="./backups/aadhar-pre-migration"
   ```
2. **Dry-Run Inventory**:
   - Query `Booking.find({ aadharPhoto: /\/image\/upload\/.*stayin\/aadhar\// }).select('_id aadharPhoto').lean()` to list legacy public Aadhaar assets without modifying anything.
3. **Convert Asset Delivery Type to `authenticated` + Invalidate CDN Cache (Official Rename API)**:
   - For each legacy `public_id` (e.g., `stayin/aadhar/rs_...`), run Cloudinary's official Upload Rename API (`cloudinary.uploader.rename`) with `type: 'upload'`, `to_type: 'authenticated'`, `overwrite: true`, and `invalidate: true`:
     ```js
     await cloudinary.uploader.rename(publicId, publicId, {
       type: 'upload',
       to_type: 'authenticated',
       resource_type: 'image',
       overwrite: true,
       invalidate: true, // Purges old public CDN edge caches globally
     });
     ```
   - Update `Booking.aadharPhoto` in MongoDB from `/image/upload/` to `/image/authenticated/` (preserving the exact `public_id` and image asset without deleting it).
4. **Verify Access**:
   - Confirm old `/image/upload/.../stayin/aadhar/...` URL returns `401/404` after CDN invalidation.
   - Confirm authorized host/guest/admin can still view the Aadhaar photo via `GET /api/bookings/:id/aadhar-photo` (which returns a 300-second expiration-enforced `private_download_url`).

## 3. Rollback
- Restore `Booking.aadharPhoto` from `./backups/aadhar-pre-migration` and run `cloudinary.uploader.rename(publicId, publicId, { type: 'authenticated', to_type: 'upload', overwrite: true, invalidate: true })` if an emergency revert is ever required.
