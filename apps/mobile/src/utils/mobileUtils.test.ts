import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidGoogleMapsUrl,
  extractCoordinatesFromGoogleMapsUrl,
  buildGoogleMapsDirectionsUrl,
  buildAddressDirectionsUrl,
} from './googleMapsUtil';
import {
  TRIP_WORKFLOW_STAGES,
  getTripStageIndex,
  getNextTripStage,
  parseWaypointActor,
  maskPhoneNumber,
} from '../constants/tripStages';

test('isValidGoogleMapsUrl accepts valid Google Maps URLs and rejects invalid ones', () => {
  assert.equal(isValidGoogleMapsUrl('https://maps.app.goo.gl/abc123'), true);
  assert.equal(isValidGoogleMapsUrl('https://www.google.com/maps/@26.1445,91.7362,17z'), true);
  assert.equal(isValidGoogleMapsUrl('https://evil.example.com/phish'), false);
  assert.equal(isValidGoogleMapsUrl(''), false);
});

test('extractCoordinatesFromGoogleMapsUrl parses lat/lng from @lat,lng URL', () => {
  const coords = extractCoordinatesFromGoogleMapsUrl('https://www.google.com/maps/@26.1445,91.7362,17z');
  assert.ok(coords);
  assert.equal(coords.latitude, 26.1445);
  assert.equal(coords.longitude, 91.7362);
});

test('extractCoordinatesFromGoogleMapsUrl returns null for non-Google-Maps URLs', () => {
  assert.equal(extractCoordinatesFromGoogleMapsUrl('https://example.com/@26.1445,91.7362'), null);
});

test('buildAddressDirectionsUrl encodes address and omits origin so Google Maps uses current location', () => {
  const url = buildAddressDirectionsUrl('Plot 25, Industrial Area & Phase-II', 'Hyderabad');
  assert.equal(
    url,
    'https://www.google.com/maps/dir/?api=1&destination=Plot%2025%2C%20Industrial%20Area%20%26%20Phase-II%2C%20Hyderabad'
  );
  assert.equal(url?.includes('origin='), false);
});

test('buildAddressDirectionsUrl handles missing or whitespace-only addresses gracefully', () => {
  assert.equal(buildAddressDirectionsUrl('', ''), null);
  assert.equal(buildAddressDirectionsUrl('   ', null), null);
  assert.equal(buildAddressDirectionsUrl(undefined, undefined), null);
});

test('buildGoogleMapsDirectionsUrl supports coordinates and fallback address', () => {
  assert.equal(
    buildGoogleMapsDirectionsUrl({ latitude: 17.385, longitude: 78.4867 }),
    'https://www.google.com/maps/dir/?api=1&destination=17.385%2C78.4867'
  );
  assert.equal(
    buildGoogleMapsDirectionsUrl({ address: 'Auto Nagar, Vijayawada' }),
    'https://www.google.com/maps/dir/?api=1&destination=Auto%20Nagar%2C%20Vijayawada'
  );
});

test('13-stage trip workflow progresses sequentially and parses actor attribution', () => {
  assert.equal(TRIP_WORKFLOW_STAGES.length, 13);
  assert.equal(TRIP_WORKFLOW_STAGES[0].id, 'LORRY_ASSIGNED');
  assert.equal(TRIP_WORKFLOW_STAGES[11].id, 'DELIVERED');
  assert.equal(TRIP_WORKFLOW_STAGES[12].id, 'COMPLETED');
  assert.equal(getTripStageIndex('DRIVER_ACCEPTED'), 1);
  assert.equal(getTripStageIndex('REACHED_PICKUP'), 3);
  assert.equal(getTripStageIndex('AT_LOADING'), 3);
  assert.equal(getNextTripStage('LORRY_ASSIGNED')?.id, 'DRIVER_ACCEPTED');
  assert.equal(getNextTripStage('UNLOADING_COMPLETED')?.id, 'DELIVERED');
  assert.equal(getNextTripStage('DELIVERED')?.id, 'COMPLETED');
  assert.equal(getNextTripStage('COMPLETED'), null);
  assert.deepEqual(parseWaypointActor('Stage updated [VENDOR: Pavani Logistics]'), {
    role: 'VENDOR',
    name: 'Pavani Logistics',
  });
});

test('maskPhoneNumber restricts contact visibility to authorized users', () => {
  assert.equal(maskPhoneNumber('+919848011223', true), '+919848011223');
  assert.equal(maskPhoneNumber('+919848011223', false), '*********1223');
  assert.equal(maskPhoneNumber('', false), 'Not available');
});
