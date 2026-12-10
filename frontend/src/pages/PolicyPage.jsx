import { Shield, LockKeyhole, Trash2 } from 'lucide-react';
import { InfoPageLayout } from '../components/common/InfoPageLayout';

const POLICY_HIGHLIGHTS = [
  {
    icon: Shield,
    accent: 'bg-sky-50 text-sky-700 border-sky-200/80',
    title: 'Private Aadhaar Handling',
    description:
      'Uploaded Aadhaar photos are used strictly for Host reservation screening and are never shown on public stay pages.',
  },
  {
    icon: LockKeyhole,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    title: 'Zero Bank Passwords or PINs',
    description:
      'Stay In never collects card numbers, UPI PINs, or bank credentials—only your 12-digit UTR/RRN reference for verification.',
  },
  {
    icon: Trash2,
    accent: 'bg-amber-50 text-amber-700 border-amber-200/80',
    title: 'Control & Data Deletion',
    description:
      'Cancel unconfirmed requests anytime or email harshchhikara1516@gmail.com to update or delete your account records.',
  },
];

const POLICY_SECTIONS = [
  {
    id: 'data-collected',
    number: '01',
    title: 'Information We Collect',
    summary: 'Account, booking, and listing details used to operate Stay In.',
    points: [
      'Account details provided during registration or Google Sign-In: full name, verified email address (OTP or Google OAuth), and 10-digit Indian mobile number.',
      'Booking and residency details: selected stay, room category, room number, guest count, check-in/check-out dates or monthly cycle, saved wishlists, and uploaded Aadhaar card photo.',
      'Host listing details: property title, address, GPS coordinates, room configurations, pricing, facilities, house rules, property photos, and Host UPI ID / payee name.',
    ],
  },
  {
    id: 'aadhaar-privacy',
    number: '02',
    title: 'Aadhaar Photo & Identity Document Policy',
    summary: 'Why Aadhaar photos are collected and who can access them.',
    points: [
      'Aadhaar card photos are compressed client-side before upload and collected strictly to help Hosts verify guest identity and safety before approving room slots.',
      'Aadhaar photos are never displayed on public property listings or search results; access is restricted to the booking Guest, the property’s Host, and authorized platform Admins for dispute or safety checks.',
      'Presenting an original government photo ID (Aadhaar, Passport, or Driving License) along with your 8-Digit Entry Pass Code remains mandatory at physical reception check-in.',
    ],
  },
  {
    id: 'upi-records',
    number: '03',
    title: 'Direct UPI Payments & UTR Verification Records',
    summary: 'Financial privacy for zero-fee Host-to-Guest payments.',
    points: [
      'Room rent and renewal payments transfer directly from your UPI app to the Host’s UPI ID. Stay In never asks for, processes, or stores UPI PINs, CVVs, card numbers, or net-banking passwords.',
      'Stay In stores only your submitted 12-digit UPI reference number (UTR / RRN), optional payment receipt screenshot, payment timestamp, and verification status so Hosts can confirm your slot and generate your Entry Pass.',
    ],
  },
  {
    id: 'storage-notifications',
    number: '04',
    title: 'Session Storage, Local Drafts & Notifications',
    summary: 'How authentication, drafts, and booking alerts work.',
    points: [
      'Stay In uses secure authentication tokens and local browser storage to keep you signed in, remember UI state, and preserve property upload drafts.',
      'We use real-time Socket.IO events and transactional emails for OTP codes, booking approval alerts, UTR verification updates, and monthly Extend Validity reminders (5 days pre-checkout through the 7-day post-checkout grace period).',
    ],
  },
  {
    id: 'third-party',
    number: '05',
    title: 'Third-Party Infrastructure & Security',
    summary: 'Services supporting authentication, media, and maps.',
    points: [
      'Stay In integrates trusted providers such as Google OAuth for sign-in, Cloudinary for optimized media storage, and OpenStreetMap/Leaflet for property location mapping.',
      'All API traffic runs over encrypted HTTPS with JWT authentication, input validation, and rate limiting. While no online system is 100% immune to risk, we restrict access strictly on a need-to-know basis.',
    ],
  },
  {
    id: 'retention-rights',
    number: '06',
    title: 'Data Retention, Deletion & User Rights',
    summary: 'How to request updates, exports, or account deletion.',
    points: [
      'You can cancel pending unconfirmed booking requests, remove saved wishlist properties, or clear form drafts directly within the app.',
      'To request correction or deletion of your account, booking history, or uploaded Aadhaar photo records, contact harshchhikara1516@gmail.com from your registered email address.',
    ],
  },
  {
    id: 'policy-contact',
    number: '07',
    title: 'Policy Updates & Grievance Contact',
    summary: 'How policy changes are communicated and who to contact.',
    points: [
      'We may update this Privacy & Platform Policy when adding new features or compliance safeguards. The “Updated” badge at the top indicates the latest revision.',
      'For any privacy questions or concerns, email harshchhikara1516@gmail.com or message @chhikara5731 on Instagram.',
    ],
  },
];

export function PolicyPage() {
  return (
    <InfoPageLayout
      badgeLabel="STAY IN • Privacy & Safety"
      statusLabel="Updated Dec 2026"
      title="Privacy & Platform Policy"
      subtitle="How Stay In handles your account information, Aadhaar verification photos, direct UPI UTR records, and real-time booking notifications."
      highlights={POLICY_HIGHLIGHTS}
      sections={POLICY_SECTIONS}
      activePath="/policy"
    />
  );
}

export default PolicyPage;
