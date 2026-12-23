// The material set a soldier's weapon models are built from. main.js builds it once per page in ensureArena
// (game.MM = makeModelMaterials(game.T)) and every soldier shares it (soldier.js cloneGuns). A soldier asked
// for before the arena exists (a team start before the lobby built the world, tools starting a match from the
// menu) used to fail deep inside a weapon model with "Cannot read properties of undefined (reading 'anod')";
// this names the cause instead. Pure, so the guard has a unit test (test/soldier_materials.test.mjs).
const WANTED = 'anod';

export function requireModelMaterials(M) {
  if (!M || typeof M !== 'object' || !M[WANTED]) {
    throw new Error('soldier: the arena material set is missing (game.MM) - build the arena (ensureArena) before a soldier');
  }
  return M;
}
