import { db, llmCalls } from '@sentinel/db';
import { setLlmSink } from '@sentinel/llm';

/** Wires LLM telemetry to the llm_calls table. Import once per entrypoint. */
setLlmSink(async (record) => {
  await db.insert(llmCalls).values(record);
});
