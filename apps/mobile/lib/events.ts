/** Events and badges on the device: thin glue over lib/events-api.ts. */
import { badgesRequest, eventsRequest, parseBadges, parseEvents, type Badge, type BitiEvent } from "./events-api";
import { callFriends, type FriendResult } from "./friends";
import type { UiLang } from "./i18n";

export const loadEvents = (lang: UiLang): Promise<FriendResult<BitiEvent[]>> => callFriends((c) => eventsRequest(c.config, c.cloud, lang), parseEvents);
export const loadBadges = (lang: UiLang): Promise<FriendResult<Badge[]>> => callFriends((c) => badgesRequest(c.config, c.cloud, lang), parseBadges);
