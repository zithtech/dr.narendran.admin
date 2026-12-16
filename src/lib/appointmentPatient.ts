/** The API sends "Name (PA_039)"; the code is what stands in the last brackets and has a digit. */
export function splitPatientName(full: string): { name: string; code: string | null } {
  const match = /^(.*\S)\s*\(([\w-]*\d[\w-]*)\)$/.exec(full.trim());
  return match?.[1] && match[2] ? { name: match[1], code: match[2] } : { name: full, code: null };
}
