import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo/content";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/hebrew/", "/privacy"], disallow: ["/learn", "/review", "/practice", "/profile", "/editorial", "/placement", "/conversation"] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
