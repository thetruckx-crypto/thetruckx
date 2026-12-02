import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidGoogleMapsUrl,
  extractCoordinatesFromGoogleMapsUrl,
} from './googleMapsUtil';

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
