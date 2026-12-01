// Local entry point uses the same checker and trusted files as the workflow.
import { join } from 'node:path';
import { islandVerdict, runIslandCheck } from './island.mjs';

export async function runTemplateCheck({ text, itemId, root }) {
  const result = runIslandCheck({ input: text, itemId, directory: join(root, 'islands'), skipId: itemId });
  return islandVerdict(itemId, result);
}
