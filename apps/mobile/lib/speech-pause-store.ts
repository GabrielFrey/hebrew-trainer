import { createSpeechPause } from "./speech-pause";
import { kvGet, kvSet } from "./storage";

export const speechPause = createSpeechPause({ get: kvGet, set: kvSet });
