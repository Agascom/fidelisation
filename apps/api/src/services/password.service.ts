import argon2 from "argon2";

// Hash factice utilisé pour conserver un temps de réponse comparable si l'utilisateur n'existe pas
const DUMMY_HASH = argon2.hash("dummy-password-timing-equalization", {
  type: argon2.argon2id,
});

export async function hashPassword(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, plainPassword: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plainPassword);
  } catch {
    return false;
  }
}

export async function verifyPasswordOrDummy(hash: string | undefined, plainPassword: string): Promise<boolean> {
  if (hash) {
    return verifyPassword(hash, plainPassword);
  }
  const dummy = await DUMMY_HASH;
  await argon2.verify(dummy, plainPassword).catch(() => false);
  return false;
}
