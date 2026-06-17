import type { ValidatorDef } from '../harness/types.js';
import { citationGrounding } from './citation-grounding.js';
import { confidenceThreshold } from './confidence-threshold.js';
import { coverageCheck } from './coverage-check.js';
import { crossModelJudge } from './cross-model-judge.js';
import { deadlineSanity } from './deadline-sanity.js';
import { schemaCheck } from './schema-check.js';

// Adding a validator = adding one file and one line here. The runner executes
// them automatically according to appliesTo and persists every result.
export const validatorRegistry: ValidatorDef[] = [
  schemaCheck,
  citationGrounding,
  crossModelJudge,
  deadlineSanity,
  confidenceThreshold,
  coverageCheck,
];
