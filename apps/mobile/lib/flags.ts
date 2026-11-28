import { parseFlags, type Flag } from "./flags-core";

const flags = parseFlags(process.env.EXPO_PUBLIC_FLAGS);

export function flag(name: Flag): boolean {
  return flags[name];
}

export { FLAG_DOCS, type Flag } from "./flags-core";
