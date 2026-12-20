/** Where learners write for help. Shown in the app and on the web pages; the address is the owner's choice. */
export const SUPPORT_EMAIL = "alexfreypublic@gmail.com";

/** mailto link with the app version in the subject, so a report says which build it is about. */
export function supportMailto(version?: string): string {
  const subject = version ? `Biti ${version}` : "Biti";
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}
