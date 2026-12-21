# Stay In — Manual Browser Testing Checklist (Admin / Host / User)

Open **3 separate browser sessions** (e.g., Normal Chrome, Incognito Window 1, Incognito Window 2):

## Session A (Admin), Session B (Host), Session C (User)

1. **Auth, Logout & Session Isolation**
   - [ ] User logs in (Session C), opens DevTools -> Application -> `sessionStorage` / `localStorage`.
   - [ ] User logs out: verify `stayin_token`, `stayin_user`, and `stayin_*` `sessionStorage` keys are cleared and Socket.IO disconnects/resets.
   - [ ] Switch accounts in Session C: verify zero previous user bookings/wishlist items appear.

2. **Aadhaar Privacy & Authorization**
   - [ ] Session C uploads an Aadhaar photo during booking -> verify `POST /api/bookings/aadhar-photo` succeeds.
   - [ ] Open the returned Aadhaar URL in an unauthenticated private tab **after stripping/changing the signature (`s--...--`)** -> verify Cloudinary rejects public unauthenticated access.
   - [ ] Session B (property host) clicks `View Photo` -> verify Aadhaar loads cleanly.
   - [ ] A different user (not owner, not host, not admin) calling `GET /api/bookings/:id/aadhar-photo` receives `403 Forbidden`.

3. **Real-Time Multi-Session Sync (No Page Refresh)**
   - [ ] **Host Approval**: Admin approves host in Session A -> Host dashboard in Session B updates automatically.
   - [ ] **Property Approval**: Admin approves/disapproves property in Session A -> Host & `/search` update automatically.
   - [ ] **Booking Request**: User requests slot in Session C -> Host `Users Visited` -> `Requests` in Session B updates automatically.
   - [ ] **Approval & Payment**: Host approves in Session B -> User booking page in Session C shows payment timer; User submits 12-digit UTR -> Host receives verification request; Host clicks Verify -> User receives Entry Pass & `/search` `% Full` updates immediately.
   - [ ] **Cancellation / Check-In / Check-Out**: Verify live updates across Host & User views.

4. **Network Drop & Backend Restart Recovery**
   - [ ] Temporarily toggle Offline -> Online in Chrome DevTools Network tab -> verify Socket.IO reconnects and `stayhub_socket_reconnected` resyncs dashboard state.
