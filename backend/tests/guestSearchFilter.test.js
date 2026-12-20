import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { matchesGuestSearchQuery } from '../../frontend/src/utils/guestFilters.js';

describe('Guest Search Filter with Entry Pass Code', () => {
  const sampleGuests = [
    {
      _id: 'b1',
      bookingReferenceId: 'BK-9876543210',
      fullName: 'Rohit Sharma',
      phone: '9876543210',
      roomNumber: '103',
      roomType: 'Double Bed',
      checkInCode: '48291034',
    },
    {
      _id: 'b2',
      bookingReferenceId: 'BK-9696969696',
      fullName: 'Munda Verma',
      phone: '9696969696',
      roomNumber: '110',
      roomType: 'Tripple Bed',
      booking: { checkInCode: '77129901' },
    },
    {
      _id: 'b3',
      bookingReferenceId: 'WALK-101',
      fullName: 'Harsh Chhikarb',
      phone: '7088015192',
      roomNumber: '101',
      roomType: 'Double Bed',
      checkInCode: '',
    },
  ];

  it('matches exact and partial 8-digit entry pass codes', () => {
    const exactMatch = sampleGuests.filter((g) => matchesGuestSearchQuery(g, '48291034'));
    assert.deepEqual(exactMatch.map((g) => g._id), ['b1']);

    const partialMatch = sampleGuests.filter((g) => matchesGuestSearchQuery(g, '1034'));
    assert.deepEqual(partialMatch.map((g) => g._id), ['b1']);
  });

  it('matches entry pass codes entered with spaces or hyphens (formatted pass code)', () => {
    const spacedMatch = sampleGuests.filter((g) => matchesGuestSearchQuery(g, '4829 1034'));
    assert.deepEqual(spacedMatch.map((g) => g._id), ['b1']);

    const dashedMatch = sampleGuests.filter((g) => matchesGuestSearchQuery(g, '7712-9901'));
    assert.deepEqual(dashedMatch.map((g) => g._id), ['b2']);
  });

  it('preserves existing guest name, phone, room, room type, and reference search', () => {
    assert.deepEqual(
      sampleGuests.filter((g) => matchesGuestSearchQuery(g, 'rohit')).map((g) => g._id),
      ['b1']
    );
    assert.deepEqual(
      sampleGuests.filter((g) => matchesGuestSearchQuery(g, '708801')).map((g) => g._id),
      ['b3']
    );
    assert.deepEqual(
      sampleGuests.filter((g) => matchesGuestSearchQuery(g, 'tripple')).map((g) => g._id),
      ['b2']
    );
    assert.deepEqual(
      sampleGuests.filter((g) => matchesGuestSearchQuery(g, 'WALK-101')).map((g) => g._id),
      ['b3']
    );
  });

  it('returns all records for blank queries and none for non-matching queries', () => {
    assert.equal(sampleGuests.filter((g) => matchesGuestSearchQuery(g, '   ')).length, 3);
    assert.equal(sampleGuests.filter((g) => matchesGuestSearchQuery(g, '99999999')).length, 0);
  });
});
