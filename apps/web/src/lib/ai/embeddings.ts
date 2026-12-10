import { embed, embedMany } from "ai";
import { EMBEDDING_MODEL } from "./providers";

const ZERO_VECTOR = new Array(768).fill(0);
const EMBED_BATCH_SIZE = 100;

export async function generateEmbedding(text: string): Promise<number[]> {
  const cleanText = text.replace(/\0/g, "").trim();
  if (!cleanText) {
    return [...ZERO_VECTOR];
  }

  const { embedding } = await embed({
    model: EMBEDDING_MODEL,
    value: cleanText,
  });

  return embedding;
}

/**
 * Generates embeddings in safe sub-batches while preserving strict 1:1 index alignment with `texts`.
 */
export async function generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
  if (!texts || texts.length === 0) return [];

  const results: number[][] = new Array(texts.length);
  const nonEmptyIndices: number[] = [];
  const nonEmptyValues: string[] = [];

  texts.forEach((raw, idx) => {
    const clean = (raw || "").replace(/\0/g, "").trim();
    if (!clean) {
      results[idx] = [...ZERO_VECTOR];
    } else {
      nonEmptyIndices.push(idx);
      nonEmptyValues.push(clean);
    }
  });

  for (let start = 0; start < nonEmptyValues.length; start += EMBED_BATCH_SIZE) {
    const slice = nonEmptyValues.slice(start, start + EMBED_BATCH_SIZE);
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: slice,
    });
    for (let j = 0; j < slice.length; j++) {
      const targetIdx = nonEmptyIndices[start + j];
      results[targetIdx] = embeddings[j] || [...ZERO_VECTOR];
    }
  }

  return results;
}
