# Stay In — MongoDB Atlas Free (M0) Optimization

## 1. Free-Tier Constraints
- **Storage**: 512 MB cap.
- **Connections**: 500 max shared connections; shared RAM/CPU.
- **Images**: Large Base64 blobs must never be persisted inside MongoDB documents.

## 2. Existing & Optimized Database Patterns
- **Indexes Audited (`backend/models/*.js`)**:
  - `Booking`: compound indexes on `(stayId, roomNumber, status, checkIn, checkOut)`, `(stayId, status, checkIn, checkOut)`, `(hostId, status, createdAt)`, `(userId, status, createdAt)`, sparse UTR indexes, `(activeExtension.status, hostId)`, `(status, checkOut)`.
  - `Stay`: `2dsphere` geospatial index, compound `(hostId, isPublished, createdAt)`, text index `(location, title, city, description)`.
  - `EmailOtp`: TTL auto-cleanup index (`expireAfterSeconds: 0`) + `(email, purpose)`.
  - `Wishlist`: unique compound index `(userId, stayId)`.
- **Connection Pooling (`backend/config/db.js`)**: Tuned `maxPoolSize: 10`, `minPoolSize: 2`, `maxIdleTimeMS: 30000`, `bufferCommands: false`.
- **Lean Auth Lookups (`backend/middleware/authMiddleware.js`)**: Added `.select('-password').lean()` in `protect` and `optionalProtect`.
- **Bounded Query Cache (`backend/utils/stayCache.js`)**: `getOrFetchCachedStay` deduplicates concurrent identical queries and supports stale-while-revalidate for public stay listings.
- **Media Offloading (`backend/utils/imageSecurity.js`)**: Rejects raw Base64 persistence in production (`> 50KB` / `NODE_ENV === 'production'`), uploading directly to Cloudinary as WebP.

## 3. Safe Manual Backup & Restoration Guide (Atlas Free M0)
1. **Manual Export (Non-Destructive)**:
   ```bash
   mongodump --uri="$MONGO_URI" --out="./backups/stayin-$(date +%Y%m%d)"
   ```
2. **Collection-Specific JSON Export**:
   ```bash
   mongoexport --uri="$MONGO_URI" --collection=bookings --out=bookings.json
   ```
3. **Safe Restoration (Into Staging / Isolated DB First)**:
   ```bash
   mongorestore --uri="$STAGING_MONGO_URI" --nsInclude="stayin.*" ./backups/stayin-YYYYMMDD
   ```
   Never run `--drop` against the production Atlas cluster without a verified backup snapshot.

## 4. Rollback
- Revert `backend/config/db.js`, `backend/middleware/authMiddleware.js`, and `backend/utils/stayCache.js`.
