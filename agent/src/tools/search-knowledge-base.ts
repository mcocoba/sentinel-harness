import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@sentinel/db';
import { createEmbeddingProvider } from '@sentinel/llm';
import { defineTool } from '../harness/types.js';

export const searchKnowledgeBase = defineTool({
  name: 'search_knowledge_base',
  description:
    'Semantic search over all archived regulatory documents (local pgvector RAG). Use it to find related passages or prior regulations.',
  input: z.object({
    query: z.string().min(3),
    limit: z.number().int().min(1).max(20).default(5),
  }),
  output: z.object({
    results: z.array(
      z.object({
        documentId: z.string(),
        versionId: z.string(),
        chunkIndex: z.number(),
        content: z.string(),
        similarity: z.number(),
      }),
    ),
  }),
  async handler(input) {
    const provider = createEmbeddingProvider();
    const [vector] = await provider.embed([input.query]);
    const literal = `[${vector.join(',')}]`;

    const rows = await db
      .execute<{
        document_id: string;
        version_id: string;
        chunk_index: number;
        content: string;
        similarity: number;
      }>(
        sql`select dv.document_id, c.document_version_id as version_id, c.chunk_index,
                   c.content, 1 - (c.embedding <=> ${literal}::vector) as similarity
            from chunks c
            join document_versions dv on dv.id = c.document_version_id
            where c.embedding is not null
            order by c.embedding <=> ${literal}::vector
            limit ${input.limit}`,
      )
      .then((r) => r.rows);

    return {
      results: rows.map((row) => ({
        documentId: row.document_id,
        versionId: row.version_id,
        chunkIndex: row.chunk_index,
        content: row.content.slice(0, 600),
        similarity: Number(row.similarity),
      })),
    };
  },
});
