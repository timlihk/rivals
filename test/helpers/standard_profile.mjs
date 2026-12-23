// Test-only control of the movement profile the Standard rule preset plays with (src/move_profile.js).
// Since 2026-12-13 Standard plays the natural profile; tests that pin the legacy profile's exact behaviour
// (golden traces, baseline 98b0425, release 4385e31, review-baseline numbers) run under it through these hooks.
// The hooks attach to the enclosing describe, or to the file when called at the top level, and restore the
// previous value afterwards so nothing leaks between groups or files.
import { before, after } from 'node:test';
import {
  setStandardPresetProfileForTest, MOVE_PROFILE_STANDARD, STANDARD_PRESET_PROFILE,
} from '../../src/move_profile.js';

export function useStandardPresetProfile(profile) {
  let prev = null;
  before(() => { prev = setStandardPresetProfileForTest(profile); });
  after(() => { setStandardPresetProfileForTest(prev); });
}

// The legacy profile (MOVE_PROFILE_STANDARD) under the Standard preset.
export const useLegacyStandardProfile = () => useStandardPresetProfile(MOVE_PROFILE_STANDARD);

// The shipped default (STANDARD_PRESET_PROFILE): for sibling groups inside a file pinned to the legacy profile.
export const useDefaultStandardProfile = () => useStandardPresetProfile(STANDARD_PRESET_PROFILE);
