import test from 'node:test';
import assert from 'node:assert/strict';
import { isOtaUpToDate } from '../src/utils/otaState.js';

const downloaded = {
  manifestVersion: '2', runningVersion: 'builtin', nativeVersion: '1.0.5', storedVersion: '2', storedNativeVersion: '1.0.5',
};

test('a downloaded update waiting for restart is not loaded again', () => {
  assert.equal(isOtaUpToDate(downloaded), true);
  assert.equal(isOtaUpToDate({ ...downloaded, runningVersion: '2', storedVersion: null }), true);
});

test('installing a new APK makes the app load the update again', () => {
  assert.equal(isOtaUpToDate({ ...downloaded, nativeVersion: '1.0.6' }), false);
  // remembered by an app version that did not store the APK yet
  assert.equal(isOtaUpToDate({ ...downloaded, storedNativeVersion: null }), false);
});

test('a newer manifest is loaded', () => {
  assert.equal(isOtaUpToDate({ ...downloaded, manifestVersion: '3' }), false);
});
