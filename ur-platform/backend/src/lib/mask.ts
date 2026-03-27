/** Redact likely PHI from free-text logs. */
export function maskForLog(input: string, maxLen = 200): string {
  let s = input.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '***-**-****');
  s = s.replace(/\b\d{10}\b/g, '**********');
  s = s.replace(/\b[\w.-]+@[\w.-]+\.\w{2,}\b/gi, '[email]');
  if (s.length > maxLen) s = `${s.slice(0, maxLen)}…`;
  return s;
}
