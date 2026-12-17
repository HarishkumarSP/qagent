import type { Api } from '../fixtures';

/** A school that is unique per call, so tests can run again without resetting the app. */
export const newSchool = () => {
  const n = Date.now().toString(36).toUpperCase().slice(-6);
  return { name: `Lakeside School ${n}`, code: `LS${n}`, email: 'office@lakeside.test', city: 'Pune' };
};

export async function createSchool(api: Api): Promise<number> {
  const res = await api('POST', '/api/schools', newSchool());
  if (res.status !== 201) throw new Error(`setup: could not create a school (HTTP ${res.status})`);
  return res.body.id;
}
