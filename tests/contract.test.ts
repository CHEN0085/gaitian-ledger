import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_QUOTA_PROFILE } from '../src/types.ts';

test('baseline quota defaults yield finite sovereign slots', () => {
  const raw = 24 - DEFAULT_QUOTA_PROFILE.sleepAndSurvivalHoursPerDay - DEFAULT_QUOTA_PROFILE.obligationHoursPerDay;
  const sovereignPerDay = raw * (1 - DEFAULT_QUOTA_PROFILE.fragmentationTaxPercent / 100);
  const blocksPerWeek = (sovereignPerDay * 7) / DEFAULT_QUOTA_PROFILE.blockHours;
  const totalBlocks = Math.floor(blocksPerWeek * 52.1775 * DEFAULT_QUOTA_PROFILE.horizonYears);
  const slots = Math.floor(totalBlocks / DEFAULT_QUOTA_PROFILE.blocksPerOpus);
  assert.equal(slots, 17);
});
