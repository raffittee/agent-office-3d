// The owner's profile on disk (P10-13): <dataDir>/profile.json, served by GET/PUT /api/profile.
// - Missing: the defaults with a new random UUID, written once.
// - Corrupt or hand-edited into something invalid: the defaults (keeping a valid ownerId), `repaired: true`, and the
//   file is left as it is until the next save, so a hand edit can still be fixed by hand.
// - The data folder can't be written (read-only, wrong owner, a file in the way): reading still works with the defaults
//   and a random owner id kept in memory (`repaired: true`), and writing throws a DataFolderError (the API says 503).
// - Writes are atomic (temp file + rename): two tabs saving at once means the last write wins, never a half file.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROFILE_MAX_BYTES, defaultProfile, isOwnerId, validateProfile, type Profile } from '../shared/profile';
import { errMsg, log } from './log';

/** The profile can't be written: the data folder is read-only, not a folder, or profile.json can't be replaced. */
export class DataFolderError extends Error {
  constructor(cause: unknown) {
    super(`the data folder isn't writable (${errMsg(cause)})`);
    this.name = 'DataFolderError';
  }
}

export class ProfileStore {
  private readonly file: string;
  /** The owner id used while the file is broken and has none, so it stays the same between reads. */
  private fallbackOwner: string | null = null;

  private readonly warnKey: string;

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'profile.json');
    this.warnKey = `profile-unusable:${this.file}`;
  }

  read(): { profile: Profile; repaired: boolean } {
    let raw: string;
    try {
      if (statSync(this.file).size > PROFILE_MAX_BYTES) return this.repaired(undefined, 'larger than 4 KB');
      raw = readFileSync(this.file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return this.repaired(undefined, errMsg(err));
      const profile = defaultProfile(randomUUID());
      try {
        this.write(profile);
      } catch (e) {
        // an unwritable data folder must not make the Boss (or GET /api/profile) fail: use the defaults in memory
        return this.repaired(undefined, e instanceof DataFolderError ? e.message : errMsg(e));
      }
      return { profile, repaired: false };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return this.repaired(undefined, 'invalid JSON');
    }
    const checked = validateProfile(parsed);
    if (checked.ok) {
      log.clearOnce(this.warnKey);
      return { profile: checked.value, repaired: false };
    }
    const owner = typeof parsed === 'object' && parsed !== null ? (parsed as { ownerId?: unknown }).ownerId : undefined;
    return this.repaired(owner, checked.error);
  }

  write(p: Profile): void {
    const checked = validateProfile(p);
    if (!checked.ok) throw new Error(`invalid profile: ${checked.error}`);
    const tmp = `${this.file}.${process.pid}.tmp`;
    try {
      mkdirSync(this.dataDir, { recursive: true });
      writeFileSync(tmp, `${JSON.stringify(checked.value, null, 2)}\n`);
      renameSync(tmp, this.file);
    } catch (err) {
      try {
        rmSync(tmp, { force: true });
      } catch {
        /* force only ignores ENOENT: with a file where the folder should be (ENOTDIR on Linux) the cleanup throws too */
      }
      throw new DataFolderError(err);
    }
    this.fallbackOwner = null;
    log.clearOnce(this.warnKey);
  }

  private repaired(owner: unknown, why: string): { profile: Profile; repaired: true } {
    // once per process (the page reads the profile every time Settings opens), until the file is good again
    log.warnOnce(this.warnKey, `profile.json unusable (${why}); using the defaults until the profile is saved.`);
    if (isOwnerId(owner)) return { profile: defaultProfile(owner), repaired: true };
    this.fallbackOwner ??= randomUUID();
    return { profile: defaultProfile(this.fallbackOwner), repaired: true };
  }
}
