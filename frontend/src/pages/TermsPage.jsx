import { IndianRupee, IdCard, Clock } from 'lucide-react';
import { InfoPageLayout } from '../components/common/InfoPageLayout';

const QUICK_HIGHLIGHTS = [
  {
    icon: IndianRupee,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    title: '0% Brokerage & Direct UPI',
    description:
      'Room payments transfer directly to the host’s verified UPI ID with zero platform commission or payment gateway surcharge.',
  },
  {
    icon: IdCard,
    accent: 'bg-sky-50 text-sky-700 border-sky-200/80',
    title: 'Aadhaar & Entry Pass Check-In',
    description:
      'Booking requests require an Aadhaar photo upload, and confirmed bookings issue an 8-digit Entry Pass verified against original Govt. ID at arrival.',
  },
  {
    icon: Clock,
    accent: 'bg-amber-50 text-amber-700 border-amber-200/80',
    title: 'Timed Approval & Renewals',
    description:
      'Submit your 12-digit UTR within the active payment timer; monthly renewals open 5 days before checkout through a 7-day grace window.',
  },
];

const TERMS_SECTIONS = [
  {
    id: 'acceptance',
    number: '01',
    title: 'Acceptance of Terms & Account Eligibility',
    summary: 'Who may use Stay In and how accounts are verified.',
    points: [
      'By accessing or using Stay In (including browsing listings, submitting reservation requests, or publishing properties as a Host), you agree to be bound by these Terms & Conditions.',
      'You must be at least 18 years of age (or legally authorized by a parent/guardian) to create an account, request a stay, or upload identity documents.',
      'Guest and Host accounts require accurate details—including full name, verified email (via OTP or Google sign-in), and a valid 10-digit Indian mobile number. You are responsible for all activity performed under your signed-in account.',
    ],
  },
  {
    id: 'platform-role',
    number: '02',
    title: 'Platform Role & Zero-Brokerage Model',
    summary: 'Stay In connects Guests directly with Property Owners without middlemen.',
    points: [
      'Stay In operates solely as an online discovery, verification, and direct reservation-tracking platform for Student PGs, Flats, Independent Rooms, and City Hotels.',
      'Stay In does not own, lease, operate, or manage listed properties, and is not a real-estate broker or landlord. Every stay arrangement and occupancy right exists directly between the Guest and the Host.',
      'Stay In charges 0% brokerage and 0% payment gateway surcharge on Guest-to-Host room payments.',
    ],
  },
  {
    id: 'listings',
    number: '03',
    title: 'Property Listings, Room Categories & Verification',
    summary: 'Pricing cycles, occupancy rules, and physical audit standards.',
    points: [
      'Properties list specific room configurations (such as Single Bed, Double Bed, Tripple Bed, or Four Bed), monthly or nightly rate cycles, room capacities, facilities, and host-defined house rules.',
      'Each listing displays applicable residency eligibility (such as Male only, Female only, Family, or Both). Guests must book only within categories matching their eligibility and room capacity limits.',
      'Badges indicating verification or physical audit reflect checks performed at onboarding/review; Guests are encouraged to review photos, location pins, facilities, and house rules before confirming.',
    ],
  },
  {
    id: 'payments',
    number: '04',
    title: 'Booking Requests & Direct UPI / UTR Verification',
    summary: 'How slot requests, timers, and 12-digit UTR checks work.',
    points: [
      'Submitting a request selects a room and dates/months along with a compulsory Aadhaar card photo upload. Requests remain PENDING until approved by the Host.',
      'Once approved, the Guest pays the exact displayed amount directly to the Host’s configured UPI ID or QR code within the active payment countdown and submits the 12-digit numeric UPI reference (UTR / RRN) and optional receipt screenshot.',
      'If a Host flags a submitted reference for recheck, the Guest must submit the corrected 12-digit UTR within the 5-minute recheck window before the reservation times out.',
      'Submitting fabricated, altered, duplicate, or invalid UTR numbers is strictly prohibited and may result in immediate cancellation and permanent account suspension.',
    ],
  },
  {
    id: 'checkin',
    number: '05',
    title: '8-Digit Entry Pass & Physical Check-In Protocol',
    summary: 'Mandatory reception verification and government ID rules.',
    points: [
      'Once the Host verifies credit in their bank/UPI statement, the booking becomes CONFIRMED and generates a unique 8-Digit Entry Pass Code along with a downloadable PDF Entry Pass.',
      'Standard check-in time is 12:00 PM unless arranged directly with the Host in advance.',
      'At reception, Guests must present their 8-Digit Entry Pass Code and an original government-issued photo ID (Aadhaar, Passport, or Driving License) matching the reservation details. Failure to provide valid original ID may result in denied check-in.',
    ],
  },
  {
    id: 'extensions',
    number: '06',
    title: 'Monthly Renewals (Extend Validity) & Grace Period',
    summary: 'How active residents extend monthly stays.',
    points: [
      'Eligible monthly/PG residents can submit an Extend Validity renewal request starting 5 days prior to their current checkout date and up to 7 days after checkout (grace window).',
      'Renewals follow the same zero-fee direct UPI flow: transferring the renewal rent to the Host’s UPI QR and submitting the 12-digit UTR for Host verification.',
      'Pending extension UTRs temporarily hold the resident’s upcoming month slot while awaiting Host confirmation. Stays not renewed within the 7-day grace window expire automatically and release the bed/room to other users.',
    ],
  },
  {
    id: 'cancellations',
    number: '07',
    title: 'Cancellations, Refunds & Direct Settlements',
    summary: 'Pre-confirmation cancellation vs. direct Host-to-Guest refunds.',
    points: [
      'Guests may cancel pending, unconfirmed booking requests directly from their Booking Details page at no fee prior to Host payment confirmation.',
      'Because room rent and booking amounts are paid directly from the Guest’s UPI account to the Host’s UPI account without Stay In holding funds, all post-payment cancellations, early departures, security deposits, and refund requests are governed by the Host’s listed rules and settled directly between the Guest and the Host.',
    ],
  },
  {
    id: 'hosts',
    number: '08',
    title: 'Host Responsibilities & Platform Subscriptions',
    summary: 'Listing integrity, payment verification, and local compliance.',
    points: [
      'Hosts must provide truthful property photos, room counts, capacities, pricing, house rules, GPS location, and valid UPI details, and keep room availability up to date.',
      'Hosts must verify incoming guest UPI/UTR credits accurately in their bank statement before confirming bookings, honor all confirmed Entry Passes, and maintain habitable, safe premises.',
      'Hosts are solely responsible for compliance with applicable local tenancy, hospitality, fire-safety, municipal, tax, and tenant/police verification laws, as well as maintaining an active Host subscription plan where required.',
    ],
  },
  {
    id: 'conduct',
    number: '09',
    title: 'Guest Conduct, Prohibited Use & Reviews',
    summary: 'Respecting house rules, community safety, and authentic feedback.',
    points: [
      'Guests agree to abide by the property’s house rules, occupancy limits, noise/visitor restrictions, and care of property fixtures.',
      'Users must not scrape platform data, bypass booking verification checks, impersonate another person, upload unlawful content, or harass Hosts or other residents.',
      'Reviews should reflect genuine firsthand stay experiences. Stay In reserves the right to moderate or remove spam, misleading, abusive, or unverified review content.',
    ],
  },
  {
    id: 'liability',
    number: '10',
    title: 'Limitation of Liability, Updates & Contact',
    summary: 'Platform disclaimer, revisions, and how to reach Stay In.',
    points: [
      'Stay In provides the web application and digital booking tools on an “as is” and “as available” basis. To the fullest extent permitted by law, Stay In is not liable for offline disputes, property condition changes, utility interruptions, personal property loss, or direct UPI transactions between Guests and Hosts.',
      'Stay In may revise these Terms & Conditions as platform features evolve. The “Updated” badge reflects the latest revision, and continued use constitutes acceptance of the updated terms.',
      'For questions, listing concerns, or legal notices regarding STAY IN Inc., email harshchhikara1516@gmail.com or reach out via our Contact Us page.',
    ],
  },
];

export function TermsPage() {
  return (
    <InfoPageLayout
      badgeLabel="STAY IN • Legal Agreement"
      statusLabel="Updated Dec 2026"
      title="Terms & Conditions"
      subtitle="Clear, straightforward terms governing how Guests discover verified PGs, flats, and rooms, complete direct zero-brokerage UPI payments, and how Hosts list and manage stays on Stay In."
      highlights={QUICK_HIGHLIGHTS}
      sections={TERMS_SECTIONS}
      activePath="/terms"
    />
  );
}

export default TermsPage;
